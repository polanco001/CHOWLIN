
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { randomUUID } from 'crypto';
import { SupabaseService } from '../supabase/supabase.service';
import { FlutterwaveProvider } from './providers/flutterwave.provider';
import { BachsProvider } from './providers/bachs.provider';

interface PaymentAttempt {
  id: string;
  reference: string;
  order_id: string | null;
  user_id: string;
  amount_kobo: number | string;
  method: string;
  status: string;
  updated_at: string;
  provider: string;
  provider_reference: string | null;
}

@Injectable()
export class PaymentReconciliationService {
  private readonly logger = new Logger(
    PaymentReconciliationService.name,
  );

  private readonly initializedGracePeriodMs = 30_000;
  private readonly reconciliationLeaseMs = 120_000;
  private readonly batchSize = 5;

  private isRunning = false;

  private readonly supportedMethods = [
    'card',
    'bank_transfer',
    'ussd',
    'internetbanking',
    'opay',
  ];

  constructor(
    private readonly supabase: SupabaseService,
    private readonly flutterwave: FlutterwaveProvider,
    private readonly bachs: BachsProvider,
  ) {}

  /**
   * Checks outstanding Flutterwave and Bachs payments
   * every 30 seconds.
   *
   * Covers order payments and wallet top-ups.
   */
  @Cron('*/30 * * * * *')
  async reconcileOutstandingPayments(): Promise<void> {
    if (this.isRunning) {
      return;
    }

    this.isRunning = true;

    try {
      const now = new Date();
      const nowIso = now.toISOString();

      const { data: attempts, error } = await this.supabase.admin
        .from('payment_attempts')
        .select(
          'id, reference, order_id, user_id, amount_kobo, method, status, updated_at, provider, provider_reference',
        )
        .in('provider', ['flutterwave', 'bash'])
        .in('status', ['initialized', 'pending'])
        .or(
          `reconciliation_locked_until.is.null,reconciliation_locked_until.lte.${nowIso}`,
        )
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

      const eligibleAttempts = (
        attempts as PaymentAttempt[]
      ).filter((attempt) => {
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
          now.getTime() - updatedAt >=
          this.initializedGracePeriodMs
        );
      });

      if (eligibleAttempts.length === 0) {
        return;
      }

      this.logger.log(
        `Found ${eligibleAttempts.length} eligible outstanding payment(s).`,
      );

      for (
        let i = 0;
        i < eligibleAttempts.length;
        i += this.batchSize
      ) {
        const batch = eligibleAttempts.slice(
          i,
          i + this.batchSize,
        );

        await Promise.allSettled(
          batch.map((attempt) =>
            this.claimAndReconcile(attempt),
          ),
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
   * Atomically claims an attempt before contacting its provider.
   * The database lock coordinates separate application instances.
   */
  private async claimAttempt(
    attempt: PaymentAttempt,
  ): Promise<string | null> {
    const token = randomUUID();
    const now = new Date();
    const lockedUntil = new Date(
      now.getTime() + this.reconciliationLeaseMs,
    ).toISOString();

    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .update({
        reconciliation_token: token,
        reconciliation_locked_until: lockedUntil,
      })
      .eq('id', attempt.id)
      .eq('status', attempt.status)
      .or(
        `reconciliation_locked_until.is.null,reconciliation_locked_until.lte.${now.toISOString()}`,
      )
      .select('id')
      .maybeSingle();

    if (error) {
      this.logger.error(
        `Could not claim payment ${attempt.reference}: ${error.message}`,
      );
      return null;
    }

    return data ? token : null;
  }

  /**
   * Reconciles an attempt only while holding its database claim.
   */
  private async claimAndReconcile(
    attempt: PaymentAttempt,
  ): Promise<void> {
    const token = await this.claimAttempt(attempt);

    if (!token) {
      return;
    }

    try {
      await this.verifyAndConfirm(attempt, token);
    } finally {
      await this.releaseClaim(attempt.id, attempt.reference, token);
    }
  }

  /**
   * Releases only the lock owned by this worker.
   */
  private async releaseClaim(
    attemptId: string,
    reference: string,
    token: string,
  ): Promise<void> {
    const { error } = await this.supabase.admin
      .from('payment_attempts')
      .update({
        reconciliation_token: null,
        reconciliation_locked_until: null,
      })
      .eq('id', attemptId)
      .eq('reconciliation_token', token);

    if (error) {
      this.logger.error(
        `Could not release reconciliation lock for ${reference}: ${error.message}`,
      );
    }
  }

  /**
   * Marks an attempt failed only after its provider explicitly
   * confirms a terminal payment state.
   */
  private async markTerminalFailure(
    attempt: PaymentAttempt,
    token: string,
  ): Promise<void> {
    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .update({
        status: 'failed',
        reconciliation_token: null,
        reconciliation_locked_until: null,
      })
      .eq('id', attempt.id)
      .eq('status', attempt.status)
      .eq('reconciliation_token', token)
      .select('id')
      .maybeSingle();

    if (error) {
      this.logger.error(
        `Could not mark terminal payment ${attempt.reference} as failed: ${error.message}`,
      );
      return;
    }

    if (!data) {
      this.logger.warn(
        `Payment ${attempt.reference} changed before its terminal state could be recorded.`,
      );
      return;
    }

    this.logger.warn(
      `${attempt.provider} confirmed payment ${attempt.reference} is terminal. The attempt was marked failed.`,
    );
  }

  /**
   * Verifies one payment directly with its actual provider.
   * The database remains responsible for final confirmation.
   */
  private async verifyAndConfirm(
    attempt: PaymentAttempt,
    token: string,
  ): Promise<void> {
    try {
      let verification;

      if (attempt.provider === 'flutterwave') {
        verification =
          await this.flutterwave.verifyPaymentByReference(
            attempt.reference,
          );
      } else if (attempt.provider === 'bash') {
        if (!attempt.provider_reference) {
          this.logger.warn(
            `Bachs payment ${attempt.reference} has no checkout ID. It remains active for investigation.`,
          );
          return;
        }

        verification = await this.bachs.verifyPayment(
          attempt.provider_reference,
        );
      } else {
        this.logger.warn(
          `Unsupported payment provider for ${attempt.reference}.`,
        );
        return;
      }

      if (!verification.isSuccessful) {
        if (verification.outcome === 'terminal') {
          await this.markTerminalFailure(attempt, token);
          return;
        }

        if (
          verification.outcome === 'pending' ||
          verification.outcome === 'unknown' ||
          !verification.outcome
        ) {
          this.logger.debug(
            `${attempt.provider} payment ${attempt.reference} remains active: ${
              verification.reason
            }`,
          );
          return;
        }

        return;
      }

      const expectedAmount = Number(attempt.amount_kobo);

      const validMethod = this.supportedMethods.includes(
        verification.method,
      );

      const methodMatches =
        attempt.method === 'hosted_checkout'
          ? validMethod
          : verification.method === attempt.method;

      const validProviderReference =
        typeof verification.providerReference === 'string' &&
        verification.providerReference.trim().length > 0 &&
        (
          attempt.provider === 'bash' ||
          /^\d+$/.test(verification.providerReference)
        );

      if (
        verification.reference !== attempt.reference ||
        !validProviderReference ||
        !Number.isSafeInteger(expectedAmount) ||
        !Number.isSafeInteger(verification.amountKobo) ||
        verification.amountKobo !== expectedAmount ||
        verification.currency !== 'NGN' ||
        !methodMatches
      ) {
        this.logger.error(
          `${attempt.provider} verification details do not match payment attempt ${attempt.reference}. The attempt remains active.`,
        );
        return;
      }

      // Promote an initialized attempt only after the provider
      // independently confirms that payment succeeded.
      if (attempt.status === 'initialized') {
        const {
          data: promotedAttempt,
          error: promotionError,
        } = await this.supabase.admin
          .from('payment_attempts')
          .update({
            status: 'pending',
          })
          .eq('id', attempt.id)
          .eq('status', 'initialized')
          .eq('reconciliation_token', token)
          .select('id')
          .maybeSingle();

        if (promotionError) {
          this.logger.error(
            `Could not safely promote initialized payment ${attempt.reference}: ${promotionError.message}`,
          );
          return;
        }

        if (!promotedAttempt) {
          const {
            data: currentAttempt,
            error: lookupError,
          } = await this.supabase.admin
            .from('payment_attempts')
            .select('status, reconciliation_token')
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

          if (
            currentAttempt?.status !== 'pending' ||
            currentAttempt?.reconciliation_token !== token
          ) {
            return;
          }
        }
      }

      // The database validates the attempt and records the
      // actual payment method and provider transaction reference.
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
            `Verified ${attempt.provider} payment ${attempt.reference} was rejected by the database: ${error.message}`,
          );
          return;
        }

        this.logger.error(
          `Could not confirm ${attempt.provider} payment ${attempt.reference}: ${error.message}`,
        );
        return;
      }

      const result = data as { status?: string } | null;

      this.logger.log(
        `${attempt.provider} payment ${attempt.reference} reconciliation result: ${
          result?.status ?? 'confirmed'
        }`,
      );
    } catch (error) {
      this.logger.warn(
        `Could not reconcile ${attempt.provider} payment ${attempt.reference}: ${
          error instanceof Error
            ? error.message
            : 'Unknown error'
        }`,
      );
    }
  }
}
