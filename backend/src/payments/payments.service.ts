
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { SupabaseService } from '../supabase/supabase.service';
import { FlutterwaveProvider } from './providers/flutterwave.provider';
import { BachsProvider } from './providers/bachs.provider';
import { InitializePaymentDto } from './payments.dto';
import {
  IPaymentProvider,
  PaymentSession,
  VerifiedPayment,
} from './providers/payment-provider.interface';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  private readonly webhookRecoveryMinutes = 5;
  private readonly checkoutMethod = 'hosted_checkout';
  private readonly supportedProviders = ['flutterwave', 'bash'];

  constructor(
    private readonly supabase: SupabaseService,
    private readonly flutterwave: FlutterwaveProvider,
    private readonly bachs: BachsProvider,
  ) {}

  private getProvider(provider: string): IPaymentProvider {
    if (provider === 'flutterwave') {
      return this.flutterwave;
    }

    if (provider === 'bash') {
      return this.bachs;
    }

    throw new BadRequestException('Unsupported payment provider');
  }

  /**
   * Check the database before creating a NEW checkout.
   *
   * Existing attempts are restored before this check so disabling a
   * provider does not strand a customer who already has a checkout.
   *
   * Webhooks and reconciliation are deliberately not blocked by this
   * setting because existing payments must still be allowed to settle.
   */
  private async assertProviderEnabled(provider: string): Promise<void> {
    const { data, error } = await this.supabase.admin
      .from('payment_providers')
      .select('code, is_active')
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

    if (!data || data.is_active !== true) {
      throw new ServiceUnavailableException(
        'This payment provider is currently unavailable',
      );
    }
  }

  /**
   * Unknown and pending verification results must not be treated as
   * definitive failures. Webhook delivery should be retried for them.
   */
  private isVerificationUnresolved(
    verification: VerifiedPayment,
  ): boolean {
    if (verification.isSuccessful) {
      return false;
    }

    return (
      verification.outcome === 'unknown' ||
      verification.outcome === 'pending' ||
      verification.retryable
    );
  }

  private formatSessionResponse(
    session: PaymentSession,
    reference: string,
    provider: string,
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
    };
  }

  private formatExistingAttempt(attempt: any) {
    if (
      typeof attempt.checkout_url !== 'string' ||
      !attempt.checkout_url.startsWith('https://')
    ) {
      return null;
    }

    return {
      method: 'hosted_checkout' as const,
      checkoutUrl: attempt.checkout_url,
      reference: attempt.reference,
    };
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
      attempt.amount_kobo !== amountKobo
    ) {
      throw new ConflictException(
        'The existing payment attempt does not match the current order',
      );
    }

    if (attempt.status === 'initialized') {
      throw new ServiceUnavailableException(
        'A payment for this order is still being initialized. Do not start another attempt.',
      );
    }

    if (attempt.status === 'pending') {
      const restored = this.formatExistingAttempt(attempt);

      if (restored) {
        return restored;
      }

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

    if (attempt.amount_kobo !== amountKobo) {
      throw new ConflictException(
        'An active wallet top-up already exists with a different amount. Complete or resolve it before starting another.',
      );
    }

    if (attempt.status === 'initialized') {
      throw new ServiceUnavailableException(
        'Your previous wallet top-up is still being initialized. Do not start another payment.',
      );
    }

    if (attempt.status === 'pending') {
      const restored = this.formatExistingAttempt(attempt);

      if (restored) {
        return restored;
      }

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

    // The backend decides the amount for an order.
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

      amountKobo = order.total_kobo;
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
        existing.amount_kobo === amountKobo &&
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

        if (restored) {
          return restored;
        }

        throw new ServiceUnavailableException(
          'The existing payment session is incomplete. Do not create another payment attempt.',
        );
      }

      if (existing.status === 'initialized') {
        throw new ServiceUnavailableException(
          'This payment attempt is still unresolved. Do not start another attempt yet.',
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

    // Only new payment attempts are subject to the provider's active flag.
    // Existing attempts above remain restorable if a provider is disabled.
    await this.assertProviderEnabled(dto.provider);

    const reference = `CHW-${randomUUID()}`;

    // Save the attempt before contacting the provider.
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
            concurrentAttempt.amount_kobo === amountKobo &&
            concurrentAttempt.order_id === (dto.orderId ?? null);

          if (!sameRequest) {
            throw new BadRequestException(
              'Idempotency key was already used for a different payment request',
            );
          }

          if (concurrentAttempt.status === 'pending') {
            const restored =
              this.formatExistingAttempt(concurrentAttempt);

            if (restored) {
              return restored;
            }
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

      if (
        session.method !== 'hosted_checkout' ||
        typeof session.checkoutUrl !== 'string' ||
        !session.checkoutUrl.startsWith('https://')
      ) {
        throw new InternalServerErrorException(
          `${dto.provider} returned an invalid hosted checkout session`,
        );
      }
    } catch (error) {
      // A provider timeout or network failure is uncertain.
      // Keep the attempt initialized so reconciliation can resolve it.
      if (
        error instanceof BadRequestException ||
        error instanceof ConflictException
      ) {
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
            `Could not mark rejected payment attempt failed: ${updateError.message}`,
          );
        }
      } else {
        this.logger.warn(
          `Payment initialization outcome is unresolved for ${reference}.`,
        );
      }

      throw error;
    }

    const { data: updatedAttempt, error: updateError } =
      await this.supabase.admin
        .from('payment_attempts')
        .update({
          checkout_url: session.checkoutUrl,
          provider_reference: session.providerReference ?? null,
          checkout_expires_at: session.checkoutExpiresAt ?? null,
          status: 'pending',
          updated_at: new Date().toISOString(),
        })
        .eq('id', attempt.id)
        .eq('status', 'initialized')
        .select('id')
        .maybeSingle();

    if (updateError || !updatedAttempt) {
      this.logger.error(
        `Payment session save failed: ${
          updateError?.message ??
          'Attempt status changed before session was saved'
        }`,
      );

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

  private async claimWebhookEvent(
    provider: string,
    eventId: string,
  ): Promise<string | null> {
    const now = new Date();
    const processingToken = randomUUID();

    const staleBefore = new Date(
      now.getTime() -
        this.webhookRecoveryMinutes * 60 * 1000,
    );

    const { data, error } = await this.supabase.admin
      .from('payment_webhook_events')
      .update({
        processing_started_at: now.toISOString(),
        processing_token: processingToken,
      })
      .eq('provider', provider)
      .eq('event_id', eventId)
      .eq('processed', false)
      .or(
        `processing_started_at.is.null,processing_started_at.lt.${staleBefore.toISOString()}`,
      )
      .select('id')
      .maybeSingle();

    if (error) {
      this.logger.error(
        `Webhook claim failed: ${error.message}`,
      );

      throw new InternalServerErrorException(
        'Could not claim webhook event',
      );
    }

    return data ? processingToken : null;
  }

  private async releaseWebhookClaim(
    provider: string,
    eventId: string,
    processingToken: string,
  ): Promise<void> {
    const { error } = await this.supabase.admin
      .from('payment_webhook_events')
      .update({
        processing_started_at: null,
        processing_token: null,
      })
      .eq('provider', provider)
      .eq('event_id', eventId)
      .eq('processed', false)
      .eq('processing_token', processingToken);

    if (error) {
      this.logger.error(
        `Could not release webhook claim: ${error.message}`,
      );
    }
  }

  private async completeWebhookEvent(
    provider: string,
    eventId: string,
    processingToken: string,
  ): Promise<void> {
    const { data, error } = await this.supabase.admin
      .from('payment_webhook_events')
      .update({
        processed: true,
        processing_started_at: null,
        processing_token: null,
      })
      .eq('provider', provider)
      .eq('event_id', eventId)
      .eq('processed', false)
      .eq('processing_token', processingToken)
      .select('id')
      .maybeSingle();

    if (error || !data) {
      this.logger.error(
        `Could not complete webhook event: ${
          error?.message ?? 'Claim ownership was lost'
        }`,
      );

      throw new InternalServerErrorException(
        'Could not complete webhook event',
      );
    }
  }

  async handleFlutterwaveWebhook(
    signature: string,
    payload: Record<string, any>,
  ) {
    const webhookProvider = 'flutterwave';

    if (
      !this.flutterwave.verifyWebhookSignature(
        payload,
        signature,
      )
    ) {
      this.logger.warn(
        'Invalid Flutterwave webhook signature',
      );

      return { status: 'ignored' };
    }

    const rawEventId =
      payload?.data?.id ?? payload?.txRef;

    const eventStatus =
      payload?.data?.status ?? 'unknown';

    const eventId =
      rawEventId !== undefined && rawEventId !== null
        ? `${String(rawEventId)}:${String(eventStatus)}`
        : '';

    if (!eventId) {
      this.logger.warn(
        'Flutterwave webhook received without an event ID',
      );

      return { status: 'ignored' };
    }

    const { error: insertError } =
      await this.supabase.admin
        .from('payment_webhook_events')
        .insert({
          provider: webhookProvider,
          event_id: eventId,
          payload,
          processed: false,
        });

    if (
      insertError &&
      insertError.code !== '23505'
    ) {
      this.logger.error(
        `Flutterwave webhook save failed: ${insertError.message}`,
      );

      throw new InternalServerErrorException(
        'Could not record webhook',
      );
    }

    const processingToken =
      await this.claimWebhookEvent(
        webhookProvider,
        eventId,
      );

    if (!processingToken) {
      const { data: existing, error: lookupError } =
        await this.supabase.admin
          .from('payment_webhook_events')
          .select('processed')
          .eq('provider', webhookProvider)
          .eq('event_id', eventId)
          .maybeSingle();

      if (lookupError) {
        throw new InternalServerErrorException(
          'Could not check webhook status',
        );
      }

      if (existing?.processed) {
        return { status: 'already_processed' };
      }

      throw new ServiceUnavailableException(
        'Webhook event is currently being processed',
      );
    }

    try {
      if (payload?.data?.status === 'successful') {
        if (!payload?.data?.id) {
          this.logger.warn(
            'Successful Flutterwave webhook without a transaction ID',
          );

          await this.completeWebhookEvent(
            webhookProvider,
            eventId,
            processingToken,
          );

          return { status: 'ignored' };
        }

        const verification =
          await this.flutterwave.verifyPayment(
            String(payload.data.id),
          );

        if (!verification.isSuccessful) {
          if (this.isVerificationUnresolved(verification)) {
            this.logger.warn(
              `Unresolved Flutterwave verification for webhook ${eventId}: ${verification.reason}`,
            );

            throw new ServiceUnavailableException(
              'Flutterwave payment verification is pending or inconclusive. Retry webhook processing.',
            );
          }

          this.logger.error(
            `Flutterwave verification rejected webhook ${eventId}: ${verification.reason}`,
          );

          await this.completeWebhookEvent(
            webhookProvider,
            eventId,
            processingToken,
          );

          return { status: 'rejected' };
        }

        const { data, error } =
          await this.supabase.admin.rpc(
            'confirm_payment',
            {
              p_reference: verification.reference,
              p_provider_reference:
                verification.providerReference,
              p_amount_kobo: verification.amountKobo,
              p_currency: verification.currency,
              p_method: verification.method,
            },
          );

        if (error) {
          if (error.code === 'P0001') {
            this.logger.error(
              `Flutterwave payment ${verification.reference} rejected: ${error.message}`,
            );

            await this.completeWebhookEvent(
              webhookProvider,
              eventId,
              processingToken,
            );

            return { status: 'rejected' };
          }

          this.logger.error(
            `Flutterwave confirm_payment failed: ${error.message}`,
          );

          throw new InternalServerErrorException(
            'Could not confirm payment',
          );
        }

        this.logger.log(
          `Flutterwave payment ${verification.reference}: ${
            (data as { status?: string })?.status
          }`,
        );
      }

      await this.completeWebhookEvent(
        webhookProvider,
        eventId,
        processingToken,
      );

      return { status: 'success' };
    } catch (error) {
      await this.releaseWebhookClaim(
        webhookProvider,
        eventId,
        processingToken,
      );

      throw error;
    }
  }

  async handleBachsWebhook(
    rawBody: string | Uint8Array,
    headers: Record<string, string | string[] | undefined>,
  ) {
    const webhookProvider = 'bash';

    if (!rawBody || rawBody.length === 0) {
      throw new BadRequestException(
        'Bachs webhook raw request body is missing',
      );
    }

    let event: ReturnType<BachsProvider['constructWebhookEvent']>;

    try {
      // The official SDK verifies the signature using the exact raw body.
      // Do not parse and re-serialize the body before this call.
      event = this.bachs.constructWebhookEvent(
        rawBody,
        headers,
      );
    } catch (error) {
      this.logger.warn(
        `Bachs webhook signature verification failed: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );

      return { status: 'ignored' };
    }

    if (
      !event ||
      typeof event.id !== 'string' ||
      !event.id.trim()
    ) {
      this.logger.warn(
        'Bachs webhook received without a valid event ID',
      );

      return { status: 'ignored' };
    }

    const eventId = event.id;

    const { error: insertError } =
      await this.supabase.admin
        .from('payment_webhook_events')
        .insert({
          provider: webhookProvider,
          event_id: eventId,
          payload: event,
          processed: false,
        });

    if (
      insertError &&
      insertError.code !== '23505'
    ) {
      this.logger.error(
        `Bachs webhook save failed: ${insertError.message}`,
      );

      throw new InternalServerErrorException(
        'Could not record Bachs webhook',
      );
    }

    const processingToken =
      await this.claimWebhookEvent(
        webhookProvider,
        eventId,
      );

    if (!processingToken) {
      const { data: existing, error: lookupError } =
        await this.supabase.admin
          .from('payment_webhook_events')
          .select('processed')
          .eq('provider', webhookProvider)
          .eq('event_id', eventId)
          .maybeSingle();

      if (lookupError) {
        throw new InternalServerErrorException(
          'Could not check Bachs webhook status',
        );
      }

      if (existing?.processed) {
        return { status: 'already_processed' };
      }

      throw new ServiceUnavailableException(
        'Bachs webhook event is currently being processed',
      );
    }

    try {
      // Only collection.succeeded can trigger payment confirmation.
      // checkout.completed alone is not proof that money was collected.
      if (event.type !== 'collection.succeeded') {
        await this.completeWebhookEvent(
          webhookProvider,
          eventId,
          processingToken,
        );

        return { status: 'acknowledged' };
      }

      const checkoutId =
        typeof event.data?.checkout_id === 'string'
          ? event.data.checkout_id
          : '';

      if (!checkoutId) {
        this.logger.warn(
          `Bachs collection.succeeded event ${eventId} has no checkout_id`,
        );

        await this.completeWebhookEvent(
          webhookProvider,
          eventId,
          processingToken,
        );

        return { status: 'ignored' };
      }

      // Verify directly with Bachs. Never trust the webhook payload
      // or browser redirect as proof of payment.
      const verification =
        await this.bachs.verifyPayment(checkoutId);

      if (!verification.isSuccessful) {
        if (this.isVerificationUnresolved(verification)) {
          this.logger.warn(
            `Unresolved Bachs verification for webhook ${eventId}: ${verification.reason}`,
          );

          throw new ServiceUnavailableException(
            'Bachs payment verification is pending or inconclusive. Retry webhook processing.',
          );
        }

        this.logger.error(
          `Bachs verification rejected webhook ${eventId}: ${verification.reason}`,
        );

        await this.completeWebhookEvent(
          webhookProvider,
          eventId,
          processingToken,
        );

        return { status: 'rejected' };
      }

      const { data, error } =
        await this.supabase.admin.rpc(
          'confirm_payment',
          {
            p_reference: verification.reference,
            p_provider_reference:
              verification.providerReference,
            p_amount_kobo: verification.amountKobo,
            p_currency: verification.currency,
            p_method: verification.method,
          },
        );

      if (error) {
        if (error.code === 'P0001') {
          this.logger.error(
            `Bachs payment ${verification.reference} rejected: ${error.message}`,
          );

          await this.completeWebhookEvent(
            webhookProvider,
            eventId,
            processingToken,
          );

          return { status: 'rejected' };
        }

        this.logger.error(
          `Bachs confirm_payment failed: ${error.message}`,
        );

        throw new InternalServerErrorException(
          'Could not confirm Bachs payment',
        );
      }

      this.logger.log(
        `Bachs payment ${verification.reference}: ${
          (data as { status?: string })?.status
        }`,
      );

      await this.completeWebhookEvent(
        webhookProvider,
        eventId,
        processingToken,
      );

      return { status: 'success' };
    } catch (error) {
      await this.releaseWebhookClaim(
        webhookProvider,
        eventId,
        processingToken,
      );

      throw error;
    }
  }
}
