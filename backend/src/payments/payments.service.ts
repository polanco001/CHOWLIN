import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { SupabaseService } from '../supabase/supabase.service';
import { FlutterwaveProvider } from './providers/flutterwave.provider';
import {
  BachsCheckoutCreationException,
  BachsProvider,
} from './providers/bachs.provider';
import { InitializePaymentDto } from './payments.dto';
import {
  IPaymentProvider,
  PaymentSession,
  VerifiedPayment,
} from './providers/payment-provider.interface';

type ConfirmPaymentErrorCode = 'P1001' | 'P1002' | 'P1003';
type PaymentProviderCode = 'flutterwave' | 'bash';

interface WebhookEventRecord {
  provider: PaymentProviderCode;
  event_id: string;
  payload: any;
}

interface PaymentAttemptForReview {
  id: string;
  reference: string;
  provider: string;
  provider_reference: string | null;
  bachs_checkout_id?: string | null;
}

interface BachsPaymentAttempt {
  id: string;
  reference: string;
  provider: string;
  amount_kobo: number;
  status: string;
  provider_reference: string | null;
  bachs_checkout_id: string | null;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  private readonly webhookRecoveryMinutes = 2;
  private readonly webhookMaxAttempts = 12;
  private readonly webhookBaseRetrySeconds = 30;
  private readonly webhookMaxRetrySeconds = 3600;
  private readonly webhookBatchSize = 5;

  private readonly checkoutMethod = 'hosted_checkout';

  private readonly bachsIdempotencyWindowMs =
    24 * 60 * 60 * 1000;

  private readonly supportedProviders: PaymentProviderCode[] = [
    'flutterwave',
    'bash',
  ];

  private readonly bachsSuccessfulEvents = new Set([
    'checkout.completed',
    'collection.succeeded',
  ]);

  private readonly bachsTerminalEvents = new Set([
    'checkout.expired',
    'checkout.failed',
    'checkout.cancelled',
    'checkout.canceled',
  ]);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly flutterwave: FlutterwaveProvider,
    private readonly bachs: BachsProvider,
  ) {}

  private getProvider(provider: string): IPaymentProvider {
    if (provider === 'flutterwave') return this.flutterwave;
    if (provider === 'bash') return this.bachs;

    throw new BadRequestException('Unsupported payment provider');
  }

  private isConfirmPaymentError(
    error: { code?: string } | null | undefined,
    code: ConfirmPaymentErrorCode,
  ): boolean {
    return error?.code === code;
  }

  private handleConfirmPaymentError(
    error: { code?: string; message?: string },
    provider: string,
    reference: string,
  ): 'rejected' | 'retry' | 'manual_review' {
    const message = error.message ?? 'Unknown database error';

    if (this.isConfirmPaymentError(error, 'P1001')) {
      this.logger.error(
        `${provider} payment ${reference} was rejected by confirm_payment and requires investigation: ${message}`,
      );
      return 'manual_review';
    }

    if (this.isConfirmPaymentError(error, 'P1002')) {
      this.logger.warn(
        `${provider} payment ${reference} requires retry: ${message}`,
      );
      return 'retry';
    }

    if (this.isConfirmPaymentError(error, 'P1003')) {
      this.logger.error(
        `${provider} payment ${reference} requires manual investigation: ${message}`,
      );
      return 'manual_review';
    }

    this.logger.error(
      `${provider} payment ${reference} encountered an unexpected database error: ${message}`,
    );

    return 'retry';
  }

  /**
   * Verify that a payment provider is enabled.
   *
   * Existing attempts can still be restored and reconciled when a
   * provider is disabled. This check applies only to new attempts.
   */
  private async assertProviderEnabled(provider: string): Promise<void> {
    const { data, error } = await this.supabase.admin
      .from('payment_providers')
      .select('code, enabled')
      .eq('code', provider)
      .maybeSingle();

    if (error) {
      this.logger.error(
        `Payment provider availability lookup failed for ${provider}: ${error.message}`,
      );

      throw new InternalServerErrorException(
        'Could not verify payment provider availability',
      );
    }

    if (!data || data.enabled !== true) {
      throw new ServiceUnavailableException(
        'This payment provider is currently unavailable',
      );
    }
  }

  private isVerificationUnresolved(
    verification: VerifiedPayment,
  ): boolean {
    if (verification.isSuccessful) return false;

    return (
      verification.outcome === 'unknown' ||
      verification.outcome === 'pending' ||
      verification.retryable
    );
  }

  /**
   * Format a newly created hosted checkout session.
   *
   * The provider is included so the customer app can restore the
   * correct provider-specific checkout after navigation or app restart.
   */
  private formatSessionResponse(
    session: PaymentSession,
    reference: string,
    provider: PaymentProviderCode,
  ) {
    if (
      session.method !== 'hosted_checkout' ||
      typeof session.checkoutUrl !== 'string' ||
      !session.checkoutUrl.startsWith('https://')
    ) {
      throw new InternalServerErrorException(
        `${provider} returned an invalid hosted checkout session`,
      );
    }

    return {
      method: 'hosted_checkout' as const,
      checkoutUrl: session.checkoutUrl,
      reference,
      provider,
    };
  }

  /**
   * Format an existing pending checkout.
   *
   * Never guess the provider. The stored provider must be one of
   * the supported providers before the session can be restored.
   */
  private formatExistingAttempt(attempt: any) {
    const provider = attempt?.provider;

    if (
      (provider !== 'flutterwave' && provider !== 'bash') ||
      typeof attempt.checkout_url !== 'string' ||
      !attempt.checkout_url.startsWith('https://') ||
      typeof attempt.reference !== 'string' ||
      !attempt.reference.trim()
    ) {
      return null;
    }

    return {
      method: 'hosted_checkout' as const,
      checkoutUrl: attempt.checkout_url,
      reference: attempt.reference,
      provider,
    };
  }

  /**
   * Persist the fact that a Bachs request is about to be dispatched.
   *
   * This update must succeed before the Bachs API is called.
   * If the process crashes after this update, the attempt is treated
   * as potentially submitted and is never replayed automatically.
   */
  private async markBachsRequestStarted(
    attemptId: string,
  ): Promise<void> {
    const now = new Date().toISOString();

    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .update({
        provider_request_started_at: now,
        updated_at: now,
      })
      .eq('id', attemptId)
      .eq('provider', 'bash')
      .eq('status', 'initialized')
      .eq('reconciliation_manual_review', false)
      .is('provider_request_started_at', null)
      .select('id')
      .maybeSingle();

    if (error || !data) {
      this.logger.error(
        `Could not reserve Bachs checkout dispatch for attempt ${attemptId}: ${
          error?.message ?? 'Attempt was not updated'
        }`,
      );

      throw new ServiceUnavailableException(
        'Chowlin could not safely reserve this Bachs checkout request. No checkout request was sent.',
      );
    }
  }

  private async flagBachsAttemptForReview(
    attempt: any,
    reasonCode: string,
    reason: string,
  ): Promise<void> {
    await this.createPaymentManualReview(
      {
        id: attempt.id,
        reference: attempt.reference,
        provider: 'bash',
        provider_reference: attempt.provider_reference ?? null,
        bachs_checkout_id: attempt.bachs_checkout_id ?? null,
      },
      reasonCode,
      reason,
    );
  }

  /**
   * Classify a failed Bachs checkout creation.
   *
   * An explicitly uncertain result is never retried automatically.
   * A confirmed non-dispatched result can safely fail the attempt.
   * Unexpected errors are treated as uncertain.
   */
  private async handleBachsCreationFailure(
    attempt: any,
    error: unknown,
  ): Promise<void> {
    if (
      error instanceof BachsCheckoutCreationException &&
      error.outcomeUnknown === true
    ) {
      await this.flagBachsAttemptForReview(
        attempt,
        'BACHS_CHECKOUT_OUTCOME_UNKNOWN',
        'Bachs checkout creation has an uncertain outcome. Chowlin will not submit another checkout creation request automatically.',
      );
      return;
    }

    if (
      error instanceof BachsCheckoutCreationException &&
      error.outcomeUnknown === false
    ) {
      const { error: updateError } =
        await this.supabase.admin
          .from('payment_attempts')
          .update({
            status: 'failed',
            provider_request_started_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', attempt.id)
          .eq('provider', 'bash')
          .eq('status', 'initialized')
          .eq('reconciliation_manual_review', false);

      if (updateError) {
        this.logger.error(
          `Could not mark confirmed Bachs failure as failed: ${updateError.message}`,
        );

        await this.flagBachsAttemptForReview(
          attempt,
          'BACHS_KNOWN_FAILURE_UPDATE_FAILED',
          'Bachs reported that checkout creation did not complete, but Chowlin could not safely update the payment attempt.',
        );
      }

      return;
    }

    await this.flagBachsAttemptForReview(
      attempt,
      'BACHS_CHECKOUT_UNEXPECTED_ERROR',
      'An unexpected error occurred during Bachs checkout initialization. The outcome cannot be safely established.',
    );
  }

  /**
   * Recover an initialized Bachs attempt only when Chowlin can
   * establish that no previous request was dispatched.
   */
  private async resumeBachsAttempt(
    attempt: any,
    email: string,
  ) {
    if (
      attempt.provider !== 'bash' ||
      typeof attempt.idempotency_key !== 'string' ||
      !attempt.idempotency_key.trim()
    ) {
      throw new ServiceUnavailableException(
        'This Bachs payment cannot be safely recovered. Manual investigation is required.',
      );
    }

    if (
      attempt.status !== 'initialized' ||
      attempt.reconciliation_manual_review === true
    ) {
      throw new ConflictException(
        'This payment attempt is no longer eligible for automatic recovery.',
      );
    }

    if (attempt.provider_request_started_at) {
      await this.flagBachsAttemptForReview(
        attempt,
        'BACHS_PREVIOUS_REQUEST_MAY_HAVE_BEEN_SENT',
        'A previous Bachs checkout request may have been submitted. Chowlin will not submit another request without reconciliation.',
      );

      throw new ServiceUnavailableException(
        'The previous Bachs checkout request may already have reached Bachs. This payment has been flagged for manual reconciliation. Do not start another payment.',
      );
    }

    const createdAt = Date.parse(attempt.created_at ?? '');

    if (
      !Number.isFinite(createdAt) ||
      Date.now() - createdAt > this.bachsIdempotencyWindowMs
    ) {
      await this.flagBachsAttemptForReview(
        attempt,
        'BACHS_IDEMPOTENCY_WINDOW_EXPIRED',
        'The original Bachs attempt is outside the permitted automatic recovery window.',
      );

      throw new ServiceUnavailableException(
        'This Bachs payment is too old for automatic recovery and requires manual reconciliation.',
      );
    }

    const amountKobo = Number(attempt.amount_kobo);

    if (
      !Number.isSafeInteger(amountKobo) ||
      amountKobo < 100 ||
      typeof attempt.reference !== 'string' ||
      !attempt.reference.trim()
    ) {
      await this.flagBachsAttemptForReview(
        attempt,
        'BACHS_INVALID_STORED_ATTEMPT',
        'The stored Bachs payment attempt contains invalid payment details.',
      );

      throw new InternalServerErrorException(
        'The stored Bachs payment attempt contains invalid payment details.',
      );
    }

    await this.markBachsRequestStarted(attempt.id);

    let session: PaymentSession;

    try {
      session = await this.bachs.createPayment({
        reference: attempt.reference,
        amountKobo,
        email,
        redirectUrl: 'chowlin://payment-callback',
        method: 'hosted_checkout',
        idempotencyKey: attempt.idempotency_key,
      });
    } catch (error) {
      await this.handleBachsCreationFailure(attempt, error);

      throw new ServiceUnavailableException(
        'The original Bachs checkout could not be safely recovered. Check the payment status or contact support before trying again.',
      );
    }

    if (
      session.method !== 'hosted_checkout' ||
      typeof session.checkoutUrl !== 'string' ||
      !session.checkoutUrl.startsWith('https://') ||
      typeof session.providerReference !== 'string' ||
      !session.providerReference.startsWith('chk_')
    ) {
      await this.flagBachsAttemptForReview(
        attempt,
        'BACHS_RECOVERY_SESSION_INVALID',
        'Bachs returned an incomplete or invalid checkout session during recovery.',
      );

      throw new ServiceUnavailableException(
        'Bachs returned an incomplete checkout session. Manual reconciliation is required.',
      );
    }

    const now = new Date().toISOString();

    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .update({
        checkout_url: session.checkoutUrl,
        provider_reference: session.providerReference,
        bachs_checkout_id: session.providerReference,
        checkout_expires_at: session.checkoutExpiresAt ?? null,
        provider_request_started_at: null,
        status: 'pending',
        updated_at: now,
      })
      .eq('id', attempt.id)
      .eq('status', 'initialized')
      .eq('reconciliation_manual_review', false)
      .select('id')
      .maybeSingle();

    if (error || !data) {
      await this.flagBachsAttemptForReview(
        attempt,
        'BACHS_RECOVERED_SESSION_SAVE_FAILED',
        'Bachs returned a checkout session, but Chowlin could not safely persist it.',
      );

      throw new ServiceUnavailableException(
        'Bachs checkout was recovered, but Chowlin could not safely save the session. Do not create another payment.',
      );
    }

    return this.formatSessionResponse(
      session,
      attempt.reference,
      'bash',
    );
  }

  private async findActiveOrderAttempt(orderId: string) {
    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .select('*')
      .eq('order_id', orderId)
      .in('provider', this.supportedProviders)
      .in('status', ['initialized', 'pending'])
      .maybeSingle();

    if (error) {
      this.logger.error(
        `Active order payment lookup failed: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Could not check for an existing order payment',
      );
    }

    return data;
  }

  private async findActiveWalletTopUpAttempt(userId: string) {
    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .select('*')
      .eq('user_id', userId)
      .in('provider', this.supportedProviders)
      .is('order_id', null)
      .in('status', ['initialized', 'pending'])
      .maybeSingle();

    if (error) {
      this.logger.error(
        `Active wallet top-up lookup failed: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Could not check for an existing wallet top-up',
      );
    }

    return data;
  }

  private restoreActiveOrderAttempt(
    attempt: any,
    userId: string,
    orderId: string,
    amountKobo: number,
  ) {
    if (attempt.user_id !== userId) {
      throw new ConflictException(
        'An active payment already exists for this order',
      );
    }

    if (
      attempt.order_id !== orderId ||
      Number(attempt.amount_kobo) !== amountKobo
    ) {
      throw new ConflictException(
        'The existing payment attempt does not match the current order',
      );
    }

    if (attempt.status === 'initialized') {
      throw new ServiceUnavailableException(
        'A payment for this order is still being initialized. Retry using the original payment request.',
      );
    }

    if (attempt.status === 'pending') {
      const restored = this.formatExistingAttempt(attempt);

      if (restored) return restored;

      throw new ServiceUnavailableException(
        'The existing payment session is incomplete. Do not create another payment attempt.',
      );
    }

    throw new ConflictException(
      'An active payment attempt already exists for this order',
    );
  }

  private restoreActiveWalletTopUpAttempt(
    attempt: any,
    userId: string,
    amountKobo: number,
  ) {
    if (attempt.user_id !== userId || attempt.order_id !== null) {
      throw new ConflictException(
        'An active wallet top-up already exists',
      );
    }

    if (Number(attempt.amount_kobo) !== amountKobo) {
      throw new ConflictException(
        'An active wallet top-up already exists with a different amount. Complete or resolve it before starting another.',
      );
    }

    if (attempt.status === 'initialized') {
      throw new ServiceUnavailableException(
        'Your previous wallet top-up is still being initialized. Retry using the original payment request.',
      );
    }

    if (attempt.status === 'pending') {
      const restored = this.formatExistingAttempt(attempt);

      if (restored) return restored;

      throw new ServiceUnavailableException(
        'Your existing wallet top-up session is incomplete. Do not create another payment attempt.',
      );
    }

    throw new ConflictException(
      'An active wallet top-up already exists',
    );
  }

  async initializePayment(
    userId: string,
    dto: InitializePaymentDto,
  ) {
    if (dto.method !== this.checkoutMethod) {
      throw new BadRequestException(
        'Only hosted checkout is supported',
      );
    }

    const provider = this.getProvider(dto.provider);

    const { data: user, error: userError } =
      await this.supabase.admin.auth.admin.getUserById(userId);

    if (userError || !user?.user?.email) {
      throw new BadRequestException('User email not found');
    }

    let amountKobo = dto.amountKobo;

    if (dto.orderId) {
      const { data: order, error: orderError } =
        await this.supabase.admin
          .from('orders')
          .select('total_kobo, customer_id, status')
          .eq('id', dto.orderId)
          .maybeSingle();

      if (orderError) {
        this.logger.error(
          `Order lookup failed: ${orderError.message}`,
        );
        throw new InternalServerErrorException(
          'Could not verify the order',
        );
      }

      if (!order || order.customer_id !== userId) {
        throw new NotFoundException('Order not found');
      }

      if (order.status !== 'pending_payment') {
        throw new BadRequestException(
          'Order is not awaiting payment',
        );
      }

      amountKobo = Number(order.total_kobo);
    }

    if (
      !Number.isSafeInteger(amountKobo) ||
      amountKobo < 100
    ) {
      throw new BadRequestException('Invalid payment amount');
    }

    const findExistingAttempt = async () => {
      const { data, error } = await this.supabase.admin
        .from('payment_attempts')
        .select('*')
        .eq('user_id', userId)
        .eq('provider', dto.provider)
        .eq('idempotency_key', dto.idempotencyKey)
        .maybeSingle();

      if (error) {
        this.logger.error(
          `Idempotency lookup failed: ${error.message}`,
        );
        throw new InternalServerErrorException(
          'Could not check payment attempt',
        );
      }

      return data;
    };

    const existing = await findExistingAttempt();

    if (existing) {
      const sameRequest =
        Number(existing.amount_kobo) === amountKobo &&
        existing.order_id === (dto.orderId ?? null) &&
        (
          existing.method === this.checkoutMethod ||
          existing.method === 'card' ||
          existing.method === 'bank_transfer'
        );

      if (!sameRequest) {
        throw new BadRequestException(
          'Idempotency key was already used for a different payment request',
        );
      }

      if (existing.status === 'pending') {
        const restored = this.formatExistingAttempt(existing);

        if (restored) return restored;

        throw new ServiceUnavailableException(
          'The existing payment session is incomplete. Do not create another payment attempt.',
        );
      }

      if (existing.status === 'initialized') {
        if (existing.provider === 'bash') {
          return this.resumeBachsAttempt(
            existing,
            user.user.email,
          );
        }

        throw new ServiceUnavailableException(
          'This Flutterwave payment is still unresolved. Chowlin will verify the original reference; another checkout will not be created.',
        );
      }

      if (existing.status === 'succeeded') {
        throw new BadRequestException(
          'This payment has already been completed',
        );
      }

      throw new BadRequestException(
        'This payment attempt failed. Start a new attempt with a new idempotency key.',
      );
    }

    if (dto.orderId) {
      const activeOrderAttempt =
        await this.findActiveOrderAttempt(dto.orderId);

      if (activeOrderAttempt) {
        return this.restoreActiveOrderAttempt(
          activeOrderAttempt,
          userId,
          dto.orderId,
          amountKobo,
        );
      }
    } else {
      const activeWalletAttempt =
        await this.findActiveWalletTopUpAttempt(userId);

      if (activeWalletAttempt) {
        return this.restoreActiveWalletTopUpAttempt(
          activeWalletAttempt,
          userId,
          amountKobo,
        );
      }
    }

    await this.assertProviderEnabled(dto.provider);

    const reference = `CHW-${randomUUID()}`;

    const { data: attempt, error: insertError } =
      await this.supabase.admin
        .from('payment_attempts')
        .insert({
          user_id: userId,
          order_id: dto.orderId ?? null,
          provider: dto.provider,
          method: this.checkoutMethod,
          reference,
          amount_kobo: amountKobo,
          idempotency_key: dto.idempotencyKey,
          status: 'initialized',
        })
        .select()
        .single();

    if (insertError || !attempt) {
      if (insertError?.code === '23505') {
        const concurrentAttempt = await findExistingAttempt();

        if (concurrentAttempt) {
          const sameRequest =
            Number(concurrentAttempt.amount_kobo) === amountKobo &&
            concurrentAttempt.order_id === (dto.orderId ?? null);

          if (!sameRequest) {
            throw new BadRequestException(
              'Idempotency key was already used for a different payment request',
            );
          }

          if (concurrentAttempt.status === 'pending') {
            const restored =
              this.formatExistingAttempt(concurrentAttempt);

            if (restored) return restored;
          }

          if (
            concurrentAttempt.status === 'initialized' &&
            concurrentAttempt.provider === 'bash'
          ) {
            return this.resumeBachsAttempt(
              concurrentAttempt,
              user.user.email,
            );
          }

          throw new ServiceUnavailableException(
            'This payment attempt is already being processed or remains unresolved.',
          );
        }

        if (dto.orderId) {
          const activeOrderAttempt =
            await this.findActiveOrderAttempt(dto.orderId);

          if (activeOrderAttempt) {
            return this.restoreActiveOrderAttempt(
              activeOrderAttempt,
              userId,
              dto.orderId,
              amountKobo,
            );
          }
        } else {
          const activeWalletAttempt =
            await this.findActiveWalletTopUpAttempt(userId);

          if (activeWalletAttempt) {
            return this.restoreActiveWalletTopUpAttempt(
              activeWalletAttempt,
              userId,
              amountKobo,
            );
          }
        }
      }

      this.logger.error(
        `Payment attempt creation failed: ${
          insertError?.message ?? 'No attempt row returned'
        }`,
      );

      throw new InternalServerErrorException(
        'Could not create payment attempt',
      );
    }

    if (dto.provider === 'bash') {
      await this.markBachsRequestStarted(attempt.id);
    }

    let session: PaymentSession;

    try {
      session = await provider.createPayment({
        reference,
        amountKobo,
        email: user.user.email,
        redirectUrl: 'chowlin://payment-callback',
        method: 'hosted_checkout',
        idempotencyKey: dto.idempotencyKey,
      });

      const validBachsCheckout =
        dto.provider !== 'bash' ||
        (
          typeof session.providerReference === 'string' &&
          session.providerReference.startsWith('chk_')
        );

      if (
        session.method !== 'hosted_checkout' ||
        typeof session.checkoutUrl !== 'string' ||
        !session.checkoutUrl.startsWith('https://') ||
        !validBachsCheckout
      ) {
        if (dto.provider === 'bash') {
          await this.flagBachsAttemptForReview(
            attempt,
            'BACHS_INVALID_CHECKOUT_SESSION',
            'Bachs returned an invalid or incomplete checkout session after checkout creation.',
          );
        }

        throw new ServiceUnavailableException(
          `${dto.provider} returned an invalid hosted checkout session`,
        );
      }
    } catch (error) {
      if (dto.provider === 'bash') {
        if (
          error instanceof BachsCheckoutCreationException
        ) {
          await this.handleBachsCreationFailure(
            attempt,
            error,
          );
        } else if (
          !(error instanceof ServiceUnavailableException) ||
          error.message.includes('invalid hosted checkout session')
        ) {
          await this.flagBachsAttemptForReview(
            attempt,
            'BACHS_CHECKOUT_UNEXPECTED_ERROR',
            'An unexpected error occurred during Bachs checkout initialization. The outcome cannot be safely established.',
          );
        } else {
          await this.flagBachsAttemptForReview(
            attempt,
            'BACHS_CHECKOUT_UNRESOLVED',
            'Bachs checkout initialization did not produce a safely recoverable session.',
          );
        }
      } else {
        // Flutterwave: the customer was never given a payment link,
        // so this attempt cannot be paid. It is safe to fail it
        // immediately so the customer can start a new payment.
        const { error: updateError } =
          await this.supabase.admin
            .from('payment_attempts')
            .update({
              status: 'failed',
              updated_at: new Date().toISOString(),
            })
            .eq('id', attempt.id)
            .eq('status', 'initialized');

        if (updateError) {
          this.logger.error(
            `Could not mark failed Flutterwave attempt ${reference} as failed: ${updateError.message}`,
          );
        }
      }

      throw error;
    }

    const now = new Date().toISOString();

    const updateValues: Record<string, any> = {
      checkout_url: session.checkoutUrl,
      provider_reference: session.providerReference ?? null,
      checkout_expires_at: session.checkoutExpiresAt ?? null,
      provider_request_started_at: null,
      status: 'pending',
      updated_at: now,
    };

    if (dto.provider === 'bash') {
      updateValues.bachs_checkout_id = session.providerReference;
    }

    const { data: updatedAttempt, error: updateError } =
      await this.supabase.admin
        .from('payment_attempts')
        .update(updateValues)
        .eq('id', attempt.id)
        .eq('status', 'initialized')
        .eq('reconciliation_manual_review', false)
        .select('id')
        .maybeSingle();

    if (updateError || !updatedAttempt) {
      this.logger.error(
        `Payment session save failed: ${
          updateError?.message ??
          'Attempt status changed before session was saved'
        }`,
      );

      if (dto.provider === 'bash') {
        await this.flagBachsAttemptForReview(
          {
            ...attempt,
            bachs_checkout_id: session.providerReference,
          },
          'BACHS_CHECKOUT_SESSION_SAVE_FAILED',
          'Bachs created a checkout session, but Chowlin could not safely save the session.',
        );
      }

      throw new InternalServerErrorException(
        'Payment session could not be saved. The attempt remains unresolved.',
      );
    }

    return this.formatSessionResponse(
      session,
      reference,
      dto.provider,
    );
  }

  async getPaymentStatus(
    userId: string,
    reference: string,
  ) {
    if (
      typeof reference !== 'string' ||
      !reference.trim()
    ) {
      throw new BadRequestException(
        'A valid payment reference is required',
      );
    }

    const normalizedReference = reference.trim();

    const { data: attempt, error } =
      await this.supabase.admin
        .from('payment_attempts')
        .select(
          'reference, order_id, amount_kobo, method, status, created_at, updated_at, provider',
        )
        .eq('user_id', userId)
        .in('provider', this.supportedProviders)
        .eq('reference', normalizedReference)
        .maybeSingle();

    if (error) {
      this.logger.error(
        `Payment status lookup failed: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Could not retrieve payment status',
      );
    }

    if (!attempt) {
      return {
        status: 'not_found' as const,
        reference: normalizedReference,
      };
    }

    const allowedStatuses = [
      'initialized',
      'pending',
      'succeeded',
      'failed',
    ];

    const status = allowedStatuses.includes(attempt.status)
      ? attempt.status
      : 'unresolved';

    return {
      status,
      reference: attempt.reference,
      orderId: attempt.order_id,
      amountKobo: attempt.amount_kobo,
      method: attempt.method,
      provider: attempt.provider,
      createdAt: attempt.created_at,
      updatedAt: attempt.updated_at,
    };
  }

  async getCurrentPayment(
    userId: string,
    orderId?: string,
  ) {
    let query = this.supabase.admin
      .from('payment_attempts')
      .select('*')
      .eq('user_id', userId)
      .in('provider', this.supportedProviders)
      .in('status', ['initialized', 'pending'])
      .order('created_at', { ascending: false })
      .limit(1);

    if (orderId) {
      query = query.eq('order_id', orderId);
    } else {
      query = query.is('order_id', null);
    }

    const { data: attempt, error } = await query.maybeSingle();

    if (error) {
      this.logger.error(
        `Current payment lookup failed: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Could not retrieve current payment',
      );
    }

    if (!attempt) {
      return {
        status: 'not_found' as const,
        payment: null,
      };
    }

    if (attempt.status === 'initialized') {
      return {
        status: 'initialized' as const,
        reference: attempt.reference,
        method: attempt.method,
        provider: attempt.provider,
        message:
          'Payment initialization is unresolved. Do not start another payment attempt.',
      };
    }

    const payment = this.formatExistingAttempt(attempt);

    if (!payment) {
      this.logger.error(
        `Payment session is incomplete for ${attempt.reference}`,
      );

      return {
        status: 'unresolved' as const,
        reference: attempt.reference,
        method: attempt.method,
        provider: attempt.provider,
        message:
          'The payment session could not be restored. Do not create another payment attempt.',
      };
    }

    return {
      status: 'pending' as const,
      payment,
    };
  }

  // ---------------------------------------------------------------------------
  // WEBHOOK INGESTION
  // ---------------------------------------------------------------------------

  private async persistWebhookEvent(
    provider: PaymentProviderCode,
    eventId: string,
    payload: unknown,
  ): Promise<'saved' | 'duplicate'> {
    const { error } = await this.supabase.admin
      .from('payment_webhook_events')
      .insert({
        provider,
        event_id: eventId,
        payload,
        processed: false,
        next_attempt_at: new Date().toISOString(),
      });

    if (!error) return 'saved';

    if (error.code === '23505') {
      const { data: existing, error: lookupError } =
        await this.supabase.admin
          .from('payment_webhook_events')
          .select('id')
          .eq('provider', provider)
          .eq('event_id', eventId)
          .maybeSingle();

      if (lookupError || !existing) {
        throw new InternalServerErrorException(
          'Could not verify the previously received webhook',
        );
      }

      return 'duplicate';
    }

    this.logger.error(
      `${provider} webhook persistence failed: ${error.message}`,
    );

    throw new InternalServerErrorException(
      'Could not durably record payment webhook',
    );
  }

  async handleFlutterwaveWebhook(
    signature: string,
    payload: Record<string, any>,
  ) {
    if (
      !this.flutterwave.verifyWebhookSignature(
        payload,
        signature,
      )
    ) {
      this.logger.warn('Invalid Flutterwave webhook signature');
      throw new UnauthorizedException(
        'Invalid Flutterwave webhook signature',
      );
    }

    if (!payload || typeof payload !== 'object') {
      throw new BadRequestException(
        'Invalid Flutterwave webhook payload',
      );
    }

    const transactionId = payload?.data?.id;

    const transactionReference =
      payload?.data?.tx_ref ??
      payload?.data?.reference ??
      payload?.tx_ref ??
      payload?.txRef;

    const eventStatus =
      payload?.data?.status ??
      payload?.event ??
      'unknown';

    const rawEventId =
      transactionId !== undefined && transactionId !== null
        ? String(transactionId)
        : typeof transactionReference === 'string'
          ? transactionReference
          : '';

    if (!rawEventId) {
      throw new BadRequestException(
        'Flutterwave webhook has no usable transaction identifier',
      );
    }

    const eventId = `${rawEventId}:${String(eventStatus)}`;

    const result = await this.persistWebhookEvent(
      'flutterwave',
      eventId,
      payload,
    );

    return {
      status: result === 'duplicate' ? 'already_received' : 'accepted',
    };
  }

  async handleBachsWebhook(
    rawBody: string | Uint8Array,
    headers: Record<string, string | string[] | undefined>,
  ) {
    if (!rawBody || rawBody.length === 0) {
      throw new BadRequestException(
        'Bachs webhook raw request body is missing',
      );
    }

    let event: ReturnType<BachsProvider['constructWebhookEvent']>;

    try {
      event = this.bachs.constructWebhookEvent(
        rawBody,
        headers,
      );
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }

      this.logger.warn('Invalid Bachs webhook signature');

      throw new UnauthorizedException(
        'Invalid Bachs webhook signature',
      );
    }

    if (
      !event ||
      typeof event.id !== 'string' ||
      !event.id.trim()
    ) {
      throw new BadRequestException(
        'Bachs webhook has no valid event ID',
      );
    }

    const result = await this.persistWebhookEvent(
      'bash',
      event.id,
      event,
    );

    return {
      status: result === 'duplicate' ? 'already_received' : 'accepted',
    };
  }

  // ---------------------------------------------------------------------------
  // WEBHOOK LOOKUP AND MANUAL REVIEW
  // ---------------------------------------------------------------------------

  private extractWebhookReference(
    provider: PaymentProviderCode,
    payload: any,
  ): string | null {
    if (provider === 'flutterwave') {
      const reference =
        payload?.data?.tx_ref ??
        payload?.data?.reference ??
        payload?.tx_ref ??
        payload?.txRef;

      return typeof reference === 'string' && reference.trim()
        ? reference.trim()
        : null;
    }

    const reference =
      payload?.data?.reference ??
      payload?.data?.payment_reference ??
      payload?.data?.metadata?.reference ??
      payload?.data?.metadata?.payment_reference;

    return typeof reference === 'string' && reference.trim()
      ? reference.trim()
      : null;
  }

  private extractBachsCheckoutId(payload: any): string | null {
    const checkoutId =
      payload?.data?.checkout_id ??
      (
        typeof payload?.data?.id === 'string' &&
        payload.data.id.startsWith('chk_')
          ? payload.data.id
          : null
      );

    return typeof checkoutId === 'string' && checkoutId.trim()
      ? checkoutId.trim()
      : null;
  }

  /**
   * Find a Bachs attempt by its permanent checkout ID.
   *
   * Do not use provider_reference for this lookup. After successful
   * confirmation, confirm_payment replaces that field with
   * the actual Bachs charge/payment ID.
   */
  private async findBachsAttemptByCheckoutId(
    checkoutId: string,
  ): Promise<BachsPaymentAttempt | null> {
    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .select(
        'id, reference, provider, amount_kobo, status, provider_reference, bachs_checkout_id',
      )
      .eq('provider', 'bash')
      .eq('bachs_checkout_id', checkoutId)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(
        `Could not locate Bachs payment attempt by checkout ID: ${error.message}`,
      );
    }

    return data as BachsPaymentAttempt | null;
  }

  /**
   * Fallback lookup for older Bachs attempts whose checkout ID
   * was not saved, but whose signed webhook contains the exact
   * Chowlin payment reference.
   */
  private async findBachsAttemptByReference(
    reference: string,
  ): Promise<BachsPaymentAttempt | null> {
    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .select(
        'id, reference, provider, amount_kobo, status, provider_reference, bachs_checkout_id',
      )
      .eq('provider', 'bash')
      .eq('reference', reference)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(
        `Could not locate Bachs payment attempt by reference: ${error.message}`,
      );
    }

    return data as BachsPaymentAttempt | null;
  }

  private async findWebhookPaymentAttempt(
    provider: PaymentProviderCode,
    payload: any,
    verification?: VerifiedPayment,
  ): Promise<PaymentAttemptForReview | null> {
    if (provider === 'bash') {
      const checkoutId = this.extractBachsCheckoutId(payload);

      if (checkoutId) {
        const checkoutAttempt =
          await this.findBachsAttemptByCheckoutId(checkoutId);

        if (checkoutAttempt) return checkoutAttempt;
      }
    }

    const verifiedReference = verification?.isSuccessful
      ? verification.reference
      : undefined;

    const reference =
      verifiedReference ??
      this.extractWebhookReference(provider, payload);

    if (reference) {
      const { data, error } = await this.supabase.admin
        .from('payment_attempts')
        .select(
          'id, reference, provider, provider_reference, bachs_checkout_id',
        )
        .eq('provider', provider)
        .eq('reference', reference)
        .maybeSingle();

      if (error) {
        throw new InternalServerErrorException(
          `Could not locate payment attempt for webhook reference: ${error.message}`,
        );
      }

      if (data) return data as PaymentAttemptForReview;
    }

    return null;
  }

  private async createPaymentManualReview(
    attempt: PaymentAttemptForReview,
    reasonCode: string,
    reason: string,
  ): Promise<void> {
    const now = new Date().toISOString();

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
      throw new InternalServerErrorException(
        `Could not save payment reconciliation review for ${attempt.reference}: ${reviewError.message}`,
      );
    }

    const { data, error: attemptError } = await this.supabase.admin
      .from('payment_attempts')
      .update({
        reconciliation_manual_review: true,
        reconciliation_token: null,
        reconciliation_locked_until: null,
      })
      .eq('id', attempt.id)
      .eq('provider', attempt.provider)
      .select('id')
      .maybeSingle();

    if (attemptError || !data) {
      throw new InternalServerErrorException(
        `Could not flag payment ${attempt.reference} for manual review: ${
          attemptError?.message ?? 'Payment attempt was not updated'
        }`,
      );
    }

    this.logger.error(
      `Payment ${attempt.reference} requires manual review. ${reasonCode}: ${reason}`,
    );
  }

  private async markWebhookForManualReview(
    provider: PaymentProviderCode,
    eventId: string,
    token: string,
    reason: string,
    reasonCode = 'WEBHOOK_MANUAL_REVIEW',
    verification?: VerifiedPayment,
  ): Promise<void> {
    const { data: event, error: lookupError } =
      await this.supabase.admin
        .from('payment_webhook_events')
        .select('payload')
        .eq('provider', provider)
        .eq('event_id', eventId)
        .eq('processed', false)
        .eq('processing_token', token)
        .maybeSingle();

    if (lookupError || !event) {
      throw new InternalServerErrorException(
        `Could not inspect webhook before manual review: ${
          lookupError?.message ?? 'Worker claim was lost'
        }`,
      );
    }

    const attempt = await this.findWebhookPaymentAttempt(
      provider,
      event.payload,
      verification,
    );

    if (attempt) {
      await this.createPaymentManualReview(
        attempt,
        reasonCode,
        reason,
      );
    } else {
      this.logger.warn(
        `Webhook ${provider}/${eventId} could not be linked to a payment attempt. Only the webhook event will be flagged.`,
      );
    }

    const now = new Date().toISOString();

    const { data, error } = await this.supabase.admin
      .from('payment_webhook_events')
      .update({
        manual_review: true,
        manual_review_at: now,
        manual_review_reason: reason,
        last_error: reason,
        processing_started_at: null,
        processing_token: null,
      })
      .eq('provider', provider)
      .eq('event_id', eventId)
      .eq('processed', false)
      .eq('processing_token', token)
      .select('id')
      .maybeSingle();

    if (error || !data) {
      throw new InternalServerErrorException(
        `Could not move webhook to manual review: ${
          error?.message ?? 'Worker claim was lost'
        }`,
      );
    }

    this.logger.error(
      `Webhook ${provider}/${eventId} requires manual review: ${reason}`,
    );
  }

  // ---------------------------------------------------------------------------
  // WEBHOOK CLAIMING, RETRIES AND COMPLETION
  // ---------------------------------------------------------------------------

  private async claimWebhookEvent(
    provider: PaymentProviderCode,
    eventId: string,
  ): Promise<string | null> {
    const now = new Date();
    const nowIso = now.toISOString();

    const staleBefore = new Date(
      now.getTime() -
        this.webhookRecoveryMinutes * 60 * 1000,
    ).toISOString();

    const token = randomUUID();

    const { data: candidate, error: lookupError } =
      await this.supabase.admin
        .from('payment_webhook_events')
        .select('processing_attempts')
        .eq('provider', provider)
        .eq('event_id', eventId)
        .eq('processed', false)
        .eq('manual_review', false)
        .lte('next_attempt_at', nowIso)
        .or(
          `processing_started_at.is.null,processing_started_at.lt.${staleBefore}`,
        )
        .maybeSingle();

    if (lookupError) {
      throw new InternalServerErrorException(
        `Webhook candidate lookup failed: ${lookupError.message}`,
      );
    }

    if (!candidate) return null;

    const { data, error } = await this.supabase.admin
      .from('payment_webhook_events')
      .update({
        processing_started_at: nowIso,
        processing_token: token,
        processing_attempts:
          (candidate.processing_attempts ?? 0) + 1,
      })
      .eq('provider', provider)
      .eq('event_id', eventId)
      .eq('processed', false)
      .eq('manual_review', false)
      .lte('next_attempt_at', nowIso)
      .or(
        `processing_started_at.is.null,processing_started_at.lt.${staleBefore}`,
      )
      .select('id')
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(
        `Webhook claim failed: ${error.message}`,
      );
    }

    return data ? token : null;
  }

  private async releaseWebhookClaim(
    provider: PaymentProviderCode,
    eventId: string,
    token: string,
    reason: string,
  ): Promise<void> {
    const { data: event, error: lookupError } =
      await this.supabase.admin
        .from('payment_webhook_events')
        .select('processing_attempts, payload')
        .eq('provider', provider)
        .eq('event_id', eventId)
        .eq('processed', false)
        .eq('processing_token', token)
        .maybeSingle();

    if (lookupError || !event) {
      this.logger.error(
        `Could not inspect webhook retry state for ${eventId}: ${
          lookupError?.message ?? 'Worker claim was lost'
        }`,
      );
      return;
    }

    const attempts = event.processing_attempts ?? 1;

    if (attempts >= this.webhookMaxAttempts) {
      await this.markWebhookForManualReview(
        provider,
        eventId,
        token,
        `Maximum processing attempts reached (${attempts}). Last error: ${reason}`,
        'WEBHOOK_RETRY_EXHAUSTED',
      );
      return;
    }

    const delaySeconds = Math.min(
      this.webhookBaseRetrySeconds *
        Math.pow(2, Math.max(0, attempts - 1)),
      this.webhookMaxRetrySeconds,
    );

    const { error } = await this.supabase.admin
      .from('payment_webhook_events')
      .update({
        processing_started_at: null,
        processing_token: null,
        next_attempt_at: new Date(
          Date.now() + delaySeconds * 1000,
        ).toISOString(),
        last_error: reason,
      })
      .eq('provider', provider)
      .eq('event_id', eventId)
      .eq('processed', false)
      .eq('processing_token', token);

    if (error) {
      this.logger.error(
        `Could not release webhook ${eventId}: ${error.message}`,
      );
      return;
    }

    this.logger.warn(
      `Webhook ${provider}/${eventId} retry scheduled in ${delaySeconds} seconds`,
    );
  }

  private async completeWebhookEvent(
    provider: PaymentProviderCode,
    eventId: string,
    token: string,
  ): Promise<void> {
    const { data, error } = await this.supabase.admin
      .from('payment_webhook_events')
      .update({
        processed: true,
        processed_at: new Date().toISOString(),
        processing_started_at: null,
        processing_token: null,
        last_error: null,
      })
      .eq('provider', provider)
      .eq('event_id', eventId)
      .eq('processed', false)
      .eq('manual_review', false)
      .eq('processing_token', token)
      .select('id')
      .maybeSingle();

    if (error || !data) {
      throw new InternalServerErrorException(
        `Could not complete webhook ${eventId}: ${
          error?.message ?? 'Worker claim was lost or event requires manual review'
        }`,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // VERIFIED PAYMENT CONFIRMATION
  // ---------------------------------------------------------------------------

  private async confirmVerifiedWebhookPayment(
    provider: PaymentProviderCode,
    eventId: string,
    token: string,
    verification: VerifiedPayment,
  ): Promise<void> {
    if (!verification.isSuccessful) {
      if (this.isVerificationUnresolved(verification)) {
        throw new ServiceUnavailableException(
          `${provider} verification is pending or inconclusive: ${verification.reason}`,
        );
      }

      await this.completeWebhookEvent(provider, eventId, token);

      this.logger.warn(
        `${provider} webhook ${eventId} was not a successful payment: ${verification.reason}`,
      );
      return;
    }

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
      const classification = this.handleConfirmPaymentError(
        error,
        provider,
        verification.reference,
      );

      if (classification === 'retry') {
        throw new ServiceUnavailableException(
          `Payment confirmation requires retry: ${error.message}`,
        );
      }

      await this.markWebhookForManualReview(
        provider,
        eventId,
        token,
        `Provider verified successful payment, but confirm_payment requires investigation: ${error.message}`,
        error.code === 'P1001'
          ? 'DATABASE_PERMANENT_REJECTION'
          : 'DATABASE_MANUAL_INVESTIGATION',
        verification,
      );

      return;
    }

    this.logger.log(
      `${provider} payment ${verification.reference} confirmed: ${
        (data as { status?: string } | null)?.status ?? 'confirmed'
      }`,
    );

    await this.completeWebhookEvent(provider, eventId, token);
  }

  // ---------------------------------------------------------------------------
  // BACHS TERMINAL CHECKOUT RECONCILIATION
  // ---------------------------------------------------------------------------

  /**
   * Reconcile an expired, failed or cancelled Bachs checkout.
   *
   * The event payload is not trusted for the final payment decision.
   * The checkout is fetched directly from Bachs, and its reference,
   * amount, currency and checkout ID must all match the Chowlin attempt.
   */
  private async reconcileBachsTerminalEvent(
    event: WebhookEventRecord,
    token: string,
    checkoutId: string,
    attempt: BachsPaymentAttempt,
    verification: VerifiedPayment,
  ): Promise<void> {
    if (verification.isSuccessful) {
      await this.markWebhookForManualReview(
        'bash',
        event.event_id,
        token,
        'Bachs webhook reported a terminal checkout event, but direct Bachs verification reports a successful payment. The payment must be investigated.',
        'BACHS_TERMINAL_EVENT_SUCCESS_CONFLICT',
        verification,
      );
      return;
    }

    if (verification.outcome !== 'terminal') {
      if (
        verification.retryable ||
        verification.outcome === 'pending' ||
        verification.outcome === 'unknown'
      ) {
        if (verification.retryable) {
          throw new ServiceUnavailableException(
            `Bachs terminal checkout verification is inconclusive: ${verification.reason}`,
          );
        }

        await this.markWebhookForManualReview(
          'bash',
          event.event_id,
          token,
          `Bachs did not provide conclusive terminal checkout evidence: ${verification.reason}`,
          'BACHS_TERMINAL_VERIFICATION_INCONCLUSIVE',
          verification,
        );
        return;
      }

      await this.markWebhookForManualReview(
        'bash',
        event.event_id,
        token,
        `Bachs checkout could not be confirmed as terminal: ${verification.reason}`,
        'BACHS_TERMINAL_STATUS_NOT_CONFIRMED',
        verification,
      );
      return;
    }

    if (
      verification.checkoutId !== checkoutId ||
      verification.reference !== attempt.reference ||
      !Number.isSafeInteger(verification.amountKobo) ||
      verification.amountKobo !== Number(attempt.amount_kobo) ||
      verification.currency !== 'NGN'
    ) {
      await this.markWebhookForManualReview(
        'bash',
        event.event_id,
        token,
        'Bachs terminal checkout identity, reference, amount or currency does not match the stored Chowlin payment attempt.',
        'BACHS_TERMINAL_CHECKOUT_DETAILS_MISMATCH',
        verification,
      );
      return;
    }

    const eventReference = this.extractWebhookReference(
      'bash',
      event.payload,
    );

    if (
      eventReference &&
      eventReference !== attempt.reference
    ) {
      await this.markWebhookForManualReview(
        'bash',
        event.event_id,
        token,
        'Bachs terminal webhook reference does not match the verified Chowlin payment attempt.',
        'BACHS_TERMINAL_EVENT_REFERENCE_MISMATCH',
        verification,
      );
      return;
    }

    const { data, error } = await this.supabase.admin.rpc(
      'reconcile_bachs_terminal_checkout',
      {
        p_reference: attempt.reference,
        p_checkout_id: checkoutId,
        p_amount_kobo: verification.amountKobo,
        p_currency: verification.currency,
        p_reason: `Bachs confirmed terminal checkout status for event ${event.event_id}: ${verification.reason}`,
      },
    );

    if (error) {
      this.logger.error(
        `Bachs terminal reconciliation failed for ${attempt.reference}: ${error.message}`,
      );

      throw new ServiceUnavailableException(
        `Could not safely reconcile Bachs terminal checkout: ${error.message}`,
      );
    }

    const result = data as { status?: string } | null;

    if (
      result?.status !== 'failed' &&
      result?.status !== 'already_failed'
    ) {
      await this.markWebhookForManualReview(
        'bash',
        event.event_id,
        token,
        `Bachs terminal checkout was verified, but Chowlin database reconciliation returned an unexpected result: ${result?.status ?? 'missing status'}.`,
        'BACHS_TERMINAL_DATABASE_RESULT_UNEXPECTED',
        verification,
      );
      return;
    }

    this.logger.warn(
      `Bachs terminal checkout reconciled. Reference: ${attempt.reference}; checkout: ${checkoutId}; result: ${result.status}`,
    );

    // The payment attempt is now safely failed. Only now may the
    // webhook event be marked processed.
    await this.completeWebhookEvent(
      'bash',
      event.event_id,
      token,
    );
  }

  // ---------------------------------------------------------------------------
  // PROVIDER-SPECIFIC WEBHOOK PROCESSING
  // ---------------------------------------------------------------------------

  private async processFlutterwaveEvent(
    event: WebhookEventRecord,
    token: string,
  ): Promise<void> {
    const payload = event.payload;
    const data = payload?.data;

    if (!data || typeof data !== 'object') {
      await this.markWebhookForManualReview(
        'flutterwave',
        event.event_id,
        token,
        'Flutterwave webhook is missing its transaction data object',
        'MALFORMED_FLUTTERWAVE_EVENT',
      );
      return;
    }

    const status = String(data.status ?? '').toLowerCase();

    if (status !== 'successful') {
      if (
        ['failed', 'cancelled', 'canceled'].includes(status)
      ) {
        await this.completeWebhookEvent(
          'flutterwave',
          event.event_id,
          token,
        );
        return;
      }

      throw new ServiceUnavailableException(
        `Flutterwave event has a non-final or unknown status: ${status || 'missing'}`,
      );
    }

    let verification: VerifiedPayment;

    if (data.id !== undefined && data.id !== null) {
      verification = await this.flutterwave.verifyPayment(
        String(data.id),
      );
    } else {
      const reference =
        data.tx_ref ??
        data.reference ??
        payload.tx_ref ??
        payload.txRef;

      if (typeof reference !== 'string' || !reference.trim()) {
        await this.markWebhookForManualReview(
          'flutterwave',
          event.event_id,
          token,
          'Successful Flutterwave event has neither a transaction ID nor a payment reference',
          'MISSING_FLUTTERWAVE_TRANSACTION_REFERENCE',
        );
        return;
      }

      verification =
        await this.flutterwave.verifyPaymentByReference(
          reference.trim(),
        );
    }

    await this.confirmVerifiedWebhookPayment(
      'flutterwave',
      event.event_id,
      token,
      verification,
    );
  }

  /**
   * Bachs success events follow the existing successful-payment
   * confirmation path.
   *
   * Terminal checkout events are handled separately and cannot be
   * completed until direct provider verification and database
   * reconciliation have both succeeded.
   */
  private async processBachsEvent(
    event: WebhookEventRecord,
    token: string,
  ): Promise<void> {
    const payload = event.payload;
    const eventType = payload?.type;

    const isSuccessfulEvent =
      typeof eventType === 'string' &&
      this.bachsSuccessfulEvents.has(eventType);

    const isTerminalEvent =
      typeof eventType === 'string' &&
      this.bachsTerminalEvents.has(eventType);

    if (!isSuccessfulEvent && !isTerminalEvent) {
      await this.markWebhookForManualReview(
        'bash',
        event.event_id,
        token,
        `Unsupported Bachs webhook event type: ${String(eventType ?? 'missing')}`,
        'UNSUPPORTED_BACHS_EVENT_TYPE',
      );
      return;
    }

    const checkoutId = this.extractBachsCheckoutId(payload);

    if (!checkoutId || !checkoutId.startsWith('chk_')) {
      await this.markWebhookForManualReview(
        'bash',
        event.event_id,
        token,
        `Bachs ${eventType} event is missing a valid checkout ID`,
        'MISSING_BACHS_CHECKOUT_ID',
      );
      return;
    }

    const eventReference = this.extractWebhookReference(
      'bash',
      payload,
    );

    let attempt =
      await this.findBachsAttemptByCheckoutId(checkoutId);

    // Older attempts may not have a saved checkout ID because the
    // checkout URL was rejected during initialization. For terminal
    // events, use the signed event reference as a strict fallback.
    if (!attempt && isTerminalEvent && eventReference) {
      attempt = await this.findBachsAttemptByReference(
        eventReference,
      );
    }

    if (!attempt) {
      await this.markWebhookForManualReview(
        'bash',
        event.event_id,
        token,
        'Bachs webhook checkout ID and reference do not match a stored Chowlin Bachs payment attempt.',
        'BACHS_CHECKOUT_ATTEMPT_NOT_FOUND',
      );
      return;
    }

    if (
      eventReference &&
      eventReference !== attempt.reference
    ) {
      await this.markWebhookForManualReview(
        'bash',
        event.event_id,
        token,
        'Bachs webhook reference does not match the Chowlin payment attempt bound to this checkout ID.',
        'BACHS_WEBHOOK_REFERENCE_MISMATCH',
      );
      return;
    }

    const verification =
      await this.bachs.verifyPayment(checkoutId);

    if (isTerminalEvent) {
      await this.reconcileBachsTerminalEvent(
        event,
        token,
        checkoutId,
        attempt,
        verification,
      );
      return;
    }

    if (verification.isSuccessful) {
      if (verification.reference !== attempt.reference) {
        await this.markWebhookForManualReview(
          'bash',
          event.event_id,
          token,
          'Bachs verified checkout reference does not match the Chowlin payment attempt bound to this checkout ID.',
          'BACHS_VERIFIED_REFERENCE_MISMATCH',
          verification,
        );
        return;
      }

      if (
        !Number.isSafeInteger(verification.amountKobo) ||
        verification.amountKobo !== Number(attempt.amount_kobo)
      ) {
        await this.markWebhookForManualReview(
          'bash',
          event.event_id,
          token,
          'Bachs verified payment amount does not match the stored Chowlin payment attempt.',
          'BACHS_VERIFIED_AMOUNT_MISMATCH',
          verification,
        );
        return;
      }

      if (
        verification.currency !== 'NGN' ||
        typeof verification.providerReference !== 'string' ||
        !verification.providerReference.trim()
      ) {
        await this.markWebhookForManualReview(
          'bash',
          event.event_id,
          token,
          'Bachs verified payment did not contain a valid NGN charge/payment identifier.',
          'BACHS_VERIFIED_PAYMENT_DETAILS_INVALID',
          verification,
        );
        return;
      }
    }

    await this.confirmVerifiedWebhookPayment(
      'bash',
      event.event_id,
      token,
      verification,
    );
  }

  private async processClaimedWebhookEvent(
    event: WebhookEventRecord,
    token: string,
  ): Promise<void> {
    try {
      if (event.provider === 'flutterwave') {
        await this.processFlutterwaveEvent(event, token);
      } else {
        await this.processBachsEvent(event, token);
      }
    } catch (error) {
      const reason =
        error instanceof Error
          ? error.message
          : 'Unknown webhook processing error';

      try {
        await this.releaseWebhookClaim(
          event.provider,
          event.event_id,
          token,
          reason,
        );
      } catch (releaseError) {
        this.logger.error(
          `Could not release webhook ${event.provider}/${event.event_id}: ${
            releaseError instanceof Error
              ? releaseError.message
              : 'Unknown release error'
          }`,
        );
      }

      this.logger.error(
        `Webhook processing failed for ${event.provider}/${event.event_id}: ${reason}`,
      );
    }
  }

  /**
   * Scheduled worker entry point.
   *
   * Events are persisted before processing. Each worker claims an
   * event, verifies it with the provider, then confirms it in the DB.
   */
  async processDueWebhookEvents(): Promise<void> {
    const nowIso = new Date().toISOString();

    const staleBefore = new Date(
      Date.now() -
        this.webhookRecoveryMinutes * 60 * 1000,
    ).toISOString();

    const { data: events, error } = await this.supabase.admin
      .from('payment_webhook_events')
      .select('provider, event_id, payload')
      .eq('processed', false)
      .eq('manual_review', false)
      .in('provider', this.supportedProviders)
      .lte('next_attempt_at', nowIso)
      .or(
        `processing_started_at.is.null,processing_started_at.lt.${staleBefore}`,
      )
      .order('received_at', { ascending: true })
      .limit(this.webhookBatchSize);

    if (error) {
      this.logger.error(
        `Webhook worker could not load due events: ${error.message}`,
      );
      return;
    }

    if (!events?.length) return;

    for (const row of events) {
      if (
        row.provider !== 'flutterwave' &&
        row.provider !== 'bash'
      ) {
        continue;
      }

      const event: WebhookEventRecord = {
        provider: row.provider,
        event_id: row.event_id,
        payload: row.payload,
      };

      try {
        const token = await this.claimWebhookEvent(
          event.provider,
          event.event_id,
        );

        if (!token) continue;

        await this.processClaimedWebhookEvent(event, token);
      } catch (error) {
        this.logger.error(
          `Webhook worker failed for ${event.provider}/${event.event_id}: ${
            error instanceof Error ? error.message : 'Unknown error'
          }`,
        );
      }
    }
  }
}