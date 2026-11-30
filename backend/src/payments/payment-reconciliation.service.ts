
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';
import { FlutterwaveProvider } from './providers/flutterwave.provider';

@Injectable()
export class PaymentReconciliationService {
  private readonly logger = new Logger(
    PaymentReconciliationService.name,
  );

  private readonly provider = 'flutterwave';
  private readonly initializedGracePeriodMs = 30_000;
  private isRunning = false;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly flutterwave: FlutterwaveProvider,
  ) {}

  /**
   * Checks outstanding Flutterwave payments every 30 seconds.
   * Covers order payments and wallet top-ups.
   */
  @Cron('*/30 * * * * *')
  async reconcileOutstandingPayments(): Promise<void> {
    if (this.isRunning) {
      return;
    }

    this.isRunning = true;

    try {
      const { data: attempts, error } = await this.supabase.admin
        .from('payment_attempts')
        .select(
          'id, reference, order_id, user_id, amount_kobo, method, status, updated_at',
        )
        .eq('provider', this.provider)
        .in('status', ['initialized', 'pending'])
        .order('updated_at', { ascending: true })
        .limit(200);

      if (error) {
        this.logger.error(
          `Could not load outstanding payments: ${error.message}`,
        );
        return;
      }

      if (!attempts || attempts.length === 0) {
        return;
      }

      const now = Date.now();

      // Give payment initialization 30 seconds to finish before
      // checking an attempt that is still marked initialized.
      const eligibleAttempts = attempts.filter((attempt) => {
        if (attempt.status === 'pending') {
          return true;
        }

        const updatedAt = Date.parse(attempt.updated_at);

        if (Number.isNaN(updatedAt)) {
          this.logger.warn(
            `Skipping initialized payment ${attempt.reference}: invalid update time.`,
          );
          return false;
        }

        return (
          now - updatedAt >= this.initializedGracePeriodMs
        );
      });

      if (eligibleAttempts.length === 0) {
        return;
      }

      this.logger.log(
        `Checking ${eligibleAttempts.length} outstanding Flutterwave payment(s).`,
      );

      // Process five payments at a time to avoid overwhelming Flutterwave.
      for (let i = 0; i < eligibleAttempts.length; i += 5) {
        const batch = eligibleAttempts.slice(i, i + 5);

        await Promise.allSettled(
          batch.map((attempt) => this.verifyAndConfirm(attempt)),
        );
      }
    } catch (error) {
      this.logger.error(
        'Background payment reconciliation failed.',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Verifies one payment directly with Flutterwave.
   * The database remains responsible for final confirmation.
   */
  private async verifyAndConfirm(attempt: {
    id: string;
    reference: string;
    order_id: string | null;
    user_id: string;
    amount_kobo: number | string;
    method: string;
    status: string;
    updated_at: string;
  }): Promise<void> {
    try {
      const verification =
        await this.flutterwave.verifyPaymentByReference(
          attempt.reference,
        );

      if (!verification.isSuccessful) {
        return;
      }

      // Validate Flutterwave's response against the original attempt.
      const expectedAmount = Number(attempt.amount_kobo);

      if (
        verification.reference !== attempt.reference ||
        !/^\d+$/.test(verification.providerReference) ||
        !Number.isSafeInteger(verification.amountKobo) ||
        verification.amountKobo !== expectedAmount ||
        verification.currency !== 'NGN' ||
        verification.method !== attempt.method
      ) {
        this.logger.error(
          `Flutterwave verification details do not match payment attempt ${attempt.reference}.`,
        );
        return;
      }

      // An initialized attempt means the provider request may have
      // timed out before Chowlin saved the payment session.
      // Promote it only after Flutterwave independently confirms success.
      if (attempt.status === 'initialized') {
        const { data: promotedAttempt, error: promotionError } =
          await this.supabase.admin
            .from('payment_attempts')
            .update({
              status: 'pending',
            })
            .eq('id', attempt.id)
            .eq('status', 'initialized')
            .select('id')
            .maybeSingle();

        if (promotionError) {
          this.logger.error(
            `Could not safely promote initialized payment ${attempt.reference}: ${promotionError.message}`,
          );
          return;
        }

        if (!promotedAttempt) {
          // Another process may have handled the payment already.
          const { data: currentAttempt, error: lookupError } =
            await this.supabase.admin
              .from('payment_attempts')
              .select('status')
              .eq('id', attempt.id)
              .maybeSingle();

          if (lookupError) {
            this.logger.error(
              `Could not recheck payment ${attempt.reference}: ${lookupError.message}`,
            );
            return;
          }

          if (currentAttempt?.status === 'succeeded') {
            return;
          }

          if (currentAttempt?.status !== 'pending') {
            return;
          }
        }
      }

      // The database checks the saved amount, method, order ownership,
      // order total and payment status before applying the payment.
      const { data, error } = await this.supabase.admin.rpc(
        'confirm_payment',
        {
          p_reference: verification.reference,
          p_provider_reference: verification.providerReference,
          p_amount_kobo: verification.amountKobo,
          p_currency: verification.currency,
          p_method: verification.method,
        },
      );

      if (error) {
        if (error.code === 'P0001') {
          this.logger.error(
            `Verified payment ${attempt.reference} was rejected by the database: ${error.message}`,
          );
          return;
        }

        this.logger.error(
          `Could not confirm payment ${attempt.reference}: ${error.message}`,
        );
        return;
      }

      const result = data as { status?: string } | null;

      this.logger.log(
        `Payment ${attempt.reference} reconciliation result: ${
          result?.status ?? 'confirmed'
        }`,
      );
    } catch (error) {
      this.logger.warn(
        `Could not reconcile payment ${attempt.reference}: ${
          error instanceof Error
            ? error.message
            : 'Unknown error'
        }`,
      );
    }
  }
}
