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
  reconciliation_attempts: number;
}

@Injectable()
export class PaymentReconciliationService {
  private readonly logger = new Logger(
    PaymentReconciliationService.name,
  );

  private readonly initializedGracePeriodMs = 30_000;
  private readonly reconciliationLeaseMs = 120_000;
  private readonly batchSize = 5;
  private readonly maximumRetryDelaySeconds = 3600;
  private readonly baseRetryDelaySeconds = 30;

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
   * Checks due outstanding Flutterwave and Bachs payments
   * every 10 seconds.
   *
   * Bachs initialized attempts without a checkout ID are deliberately
   * skipped. PaymentsService can recover those using the original
   * idempotency key when the customer retries initialization.
   */
  @Cron('*/10 * * * * *')
  async reconcileOutstandingPayments(): Promise<void> {
    if (this.isRunning) return;

    this.isRunning = true;

    try {
      const now = new Date();
      const nowIso = now.toISOString();

      const { data: attempts, error } = await this.supabase.admin
        .from('payment_attempts')
        .select(
          'id, reference, order_id, user_id, amount_kobo, method, status, updated_at, provider, provider_reference, reconciliation_attempts',
        )
        .in('provider', ['flutterwave', 'bash'])
        .in('status', ['initialized', 'pending'])
        .eq('reconciliation_manual_review', false)
        .lte('reconciliation_next_attempt_at', nowIso)
        .or(
          `reconciliation_locked_until.is.null,reconciliation_locked_until.lte.${nowIso}`,
        )
        .order('reconciliation_next_attempt_at', {
          ascending: true,
        })
        .order('updated_at', { ascending: true })
        .limit(200);

      if (error) {
        this.logger.error(
          `Could not load outstanding payments: ${error.message}`,
        );
        return;
      }

      if (!attempts?.length) return;

      const eligibleAttempts = attempts.filter(
        (attempt: PaymentAttempt) => {
          if (
            attempt.provider === 'bash' &&
            attempt.status === 'initialized' &&
            !attempt.provider_reference
          ) {
            // No checkout ID exists to query yet. Do not send this
            // attempt to manual review; the original idempotency key
            // is used by PaymentsService to recover its checkout.
            return false;
          }

          if (attempt.status === 'pending') return true;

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
        },
      );

      if (!eligibleAttempts.length) return;

      this.logger.log(
        `Found ${eligibleAttempts.length} due outstanding payment(s).`,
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
          batch.map((attempt: PaymentAttempt) =>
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
    const nowIso = now.toISOString();

    const lockedUntil = new Date(
      now.getTime() + this.reconciliationLeaseMs,
    ).toISOString();

    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .update({
        reconciliation_token: token,
        reconciliation_locked_until: lockedUntil,
        reconciliation_attempts:
          Number(attempt.reconciliation_attempts ?? 0) + 1,
      })
      .eq('id', attempt.id)
      .eq('status', attempt.status)
      .eq('reconciliation_manual_review', false)
      .lte('reconciliation_next_attempt_at', nowIso)
      .or(
        `reconciliation_locked_until.is.null,reconciliation_locked_until.lte.${nowIso}`,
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

    if (!token) return;

    try {
      await this.verifyAndConfirm(attempt, token);
    } finally {
      await this.releaseClaim(
        attempt.id,
        attempt.reference,
        token,
      );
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
   * Schedules another provider check using exponential backoff.
   * Delay starts at 30 seconds and cannot exceed one hour.
   */
  private async scheduleRetry(
    attempt: PaymentAttempt,
    token: string,
    reason: string,
  ): Promise<void> {
    // The attempt object was loaded before claimAttempt added one to
    // the stored counter, so add that one here to match the database.
    const attempts =
      Number(attempt.reconciliation_attempts ?? 0) + 1;

    const exponent = Math.min(attempts - 1, 10);

    const delaySeconds = Math.min(
      this.maximumRetryDelaySeconds,
      this.baseRetryDelaySeconds * 2 ** exponent,
    );

    const nextAttemptAt = new Date(
      Date.now() + delaySeconds * 1000,
    ).toISOString();

    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .update({
        reconciliation_next_attempt_at: nextAttemptAt,
      })
      .eq('id', attempt.id)
      .eq('reconciliation_token', token)
      .eq('reconciliation_manual_review', false)
      .select('id')
      .maybeSingle();

    if (error || !data) {
      this.logger.error(
        `Could not schedule retry for ${attempt.reference}: ${
          error?.message ?? 'Reconciliation claim was lost'
        }`,
      );
      return;
    }

    this.logger.warn(
      `Payment ${attempt.reference} will be checked again in ${delaySeconds} seconds. Reason: ${reason}`,
    );
  }

  /**
   * Stores a durable manual-review record and stops automatic checks.
   * The payment attempt itself is not marked failed.
   */
  private async markManualReview(
    attempt: PaymentAttempt,
    token: string,
    reasonCode: string,
    reason: string,
  ): Promise<void> {
    const now = new Date().toISOString();

    const { data: flaggedAttempt, error: attemptError } =
      await this.supabase.admin
        .from('payment_attempts')
        .update({
          reconciliation_manual_review: true,
          reconciliation_token: null,
          reconciliation_locked_until: null,
        })
        .eq('id', attempt.id)
        .eq('reconciliation_token', token)
        .eq('reconciliation_manual_review', false)
        .select('id')
        .maybeSingle();

    if (attemptError || !flaggedAttempt) {
      this.logger.error(
        `Could not flag payment ${attempt.reference} for manual review: ${
          attemptError?.message ?? 'Reconciliation claim was lost'
        }`,
      );
      return;
    }

    const { error: reviewError } = await this.supabase.admin
      .from('payment_reconciliation_reviews')
      .upsert(
        {
          attempt_id: attempt.id,
          reference: attempt.reference,
          provider: attempt.provider,
          reason_code: reasonCode,
          reason,
          status: 'pending',
          updated_at: now,
        },
        {
          onConflict: 'attempt_id',
        },
      );

    if (reviewError) {
      this.logger.error(
        `Payment ${attempt.reference} was flagged for manual review, but its review record could not be saved: ${reviewError.message}`,
      );

      // Keep the payment flagged. It must not be automatically
      // confirmed or retried after being classified for review.
      return;
    }

    this.logger.error(
      `Payment ${attempt.reference} requires manual review. ${reasonCode}: ${reason}`,
    );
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
        // Flutterwave can be checked using Chowlin's original
        // transaction reference, even if its response was lost.
        verification =
          await this.flutterwave.verifyPaymentByReference(
            attempt.reference,
          );
      } else if (attempt.provider === 'bash') {
        if (!attempt.provider_reference) {
          if (attempt.status === 'initialized') {
            // A Bachs checkout ID has not been saved. PaymentsService
            // must recover the original checkout using its idempotency
            // key when the customer retries initialization.
            return;
          }

          await this.markManualReview(
            attempt,
            token,
            'MISSING_PROVIDER_REFERENCE',
            'Bachs payment is pending but has no stored checkout ID.',
          );
          return;
        }

        verification = await this.bachs.verifyPayment(
          attempt.provider_reference,
        );
      } else {
        await this.markManualReview(
          attempt,
          token,
          'UNSUPPORTED_PROVIDER',
          `Unsupported provider: ${attempt.provider}`,
        );
        return;
      }

      if (!verification.isSuccessful) {
        if (verification.outcome === 'terminal') {
          await this.markTerminalFailure(attempt, token);
          return;
        }

        if (
          verification.retryable === true ||
          verification.outcome === 'pending'
        ) {
          await this.scheduleRetry(
            attempt,
            token,
            verification.reason ||
              verification.outcome ||
              'Provider has not confirmed successful payment.',
          );
          return;
        }

        // Unknown or inconclusive non-retryable results should not
        // be retried forever or incorrectly marked as failed.
        await this.markManualReview(
          attempt,
          token,
          'INCONCLUSIVE_PROVIDER_VERIFICATION',
          verification.reason ||
            'Provider returned an inconclusive non-retryable verification result.',
        );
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
        await this.markManualReview(
          attempt,
          token,
          'VERIFICATION_MISMATCH',
          [
            'Provider reported a successful payment, but its verified details do not match the payment attempt.',
            `Reference match: ${verification.reference === attempt.reference}.`,
            `Provider reference valid: ${validProviderReference}.`,
            `Amount match: ${verification.amountKobo === expectedAmount}.`,
            `Currency: ${verification.currency}.`,
            `Payment method match: ${methodMatches}.`,
          ].join(' '),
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
          await this.scheduleRetry(
            attempt,
            token,
            `Could not safely promote initialized payment: ${promotionError.message}`,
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
            await this.scheduleRetry(
              attempt,
              token,
              `Could not recheck payment after promotion: ${lookupError.message}`,
            );
            return;
          }

          if (currentAttempt?.status === 'succeeded') return;

          if (
            currentAttempt?.status !== 'pending' ||
            currentAttempt?.reconciliation_token !== token
          ) {
            return;
          }
        }
      }

      // SQL confirm_payment is the authority for crediting wallets
      // and transitioning orders to awaiting_vendor.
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
        if (error.code === 'P1001') {
          await this.markManualReview(
            attempt,
            token,
            'DATABASE_PERMANENT_REJECTION',
            `The provider verified payment success, but confirm_payment rejected it: ${error.message}`,
          );
          return;
        }

        if (error.code === 'P1002') {
          await this.scheduleRetry(
            attempt,
            token,
            `Database requested retry: ${error.message}`,
          );
          return;
        }

        if (error.code === 'P1003') {
          await this.markManualReview(
            attempt,
            token,
            'DATABASE_MANUAL_INVESTIGATION',
            `confirm_payment requires investigation: ${error.message}`,
          );
          return;
        }

        await this.scheduleRetry(
          attempt,
          token,
          `Unexpected database confirmation error: ${error.message}`,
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
      const reason =
        error instanceof Error
          ? error.message
          : 'Unknown provider or reconciliation error';

      this.logger.warn(
        `Could not reconcile ${attempt.provider} payment ${attempt.reference}: ${reason}`,
      );

      await this.scheduleRetry(
        attempt,
        token,
        reason,
      );
    }
  }
}