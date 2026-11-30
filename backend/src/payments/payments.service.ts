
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
import { InitializePaymentDto } from './payments.dto';
import { PaymentSession } from './providers/payment-provider.interface';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  private readonly webhookProvider = 'flutterwave';
  private readonly webhookRecoveryMinutes = 5;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly flutterwave: FlutterwaveProvider,
  ) {}

  private formatSessionResponse(
    session: PaymentSession,
    reference: string,
  ) {
    if (session.method === 'card') {
      return {
        method: 'card' as const,
        checkoutUrl: session.checkoutUrl,
        reference,
      };
    }

    return {
      method: 'bank_transfer' as const,
      accountNumber: session.accountNumber,
      bankName: session.bankName,
      accountName: session.accountName,
      note: session.note,
      orderRef: session.orderRef,
      flwReference: session.flwReference,
      expiresAt: session.expiresAt,
      reference,
    };
  }

  private formatExistingAttempt(attempt: any) {
    if (attempt.method === 'card') {
      if (
        typeof attempt.checkout_url !== 'string' ||
        !attempt.checkout_url.startsWith('https://')
      ) {
        return null;
      }

      return {
        method: 'card' as const,
        checkoutUrl: attempt.checkout_url,
        reference: attempt.reference,
      };
    }

    if (attempt.method === 'bank_transfer') {
      if (
        typeof attempt.virtual_account_number !== 'string' ||
        typeof attempt.virtual_account_bank_name !== 'string' ||
        typeof attempt.virtual_account_order_ref !== 'string' ||
        typeof attempt.virtual_account_flw_ref !== 'string' ||
        typeof attempt.virtual_account_expires_at !== 'string'
      ) {
        return null;
      }

      return {
        method: 'bank_transfer' as const,
        accountNumber: attempt.virtual_account_number,
        bankName: attempt.virtual_account_bank_name,
        accountName: attempt.virtual_account_name ?? undefined,
        note: attempt.virtual_account_note ?? undefined,
        orderRef: attempt.virtual_account_order_ref,
        flwReference: attempt.virtual_account_flw_ref,
        expiresAt: attempt.virtual_account_expires_at,
        reference: attempt.reference,
      };
    }

    return null;
  }

  /**
   * Finds the active Flutterwave attempt for an order.
   * Protected by payment_attempts_one_active_flutterwave_order.
   */
  private async findActiveOrderAttempt(orderId: string) {
    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .select('*')
      .eq('order_id', orderId)
      .eq('provider', this.webhookProvider)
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

  /**
   * Finds the active Flutterwave wallet top-up for a customer.
   * Wallet top-ups have order_id = null.
   * Protected by payment_attempts_one_active_flutterwave_wallet_topup.
   */
  private async findActiveWalletTopUpAttempt(userId: string) {
    const { data, error } = await this.supabase.admin
      .from('payment_attempts')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', this.webhookProvider)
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

  /**
   * Restores an existing order payment.
   */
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

  /**
   * Restores an existing wallet top-up.
   * Never creates another provider charge while one is active.
   */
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

    // Find an existing attempt using the persistent idempotency key.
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
        existing.method === dto.method &&
        existing.order_id === (dto.orderId ?? null);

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
          'This payment attempt is still unresolved. Do not create another attempt yet.',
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

    // Check for an existing active attempt before inserting.
    if (dto.orderId) {
      const activeOrderAttempt = await this.findActiveOrderAttempt(
        dto.orderId,
      );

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

    const reference = `CHW-${randomUUID()}`;

    // Save the attempt before contacting Flutterwave.
    const { data: attempt, error: insertError } =
      await this.supabase.admin
        .from('payment_attempts')
        .insert({
          user_id: userId,
          order_id: dto.orderId ?? null,
          provider: dto.provider,
          method: dto.method,
          reference,
          amount_kobo: amountKobo,
          idempotency_key: dto.idempotencyKey,
          status: 'initialized',
        })
        .select()
        .single();

    if (insertError || !attempt) {
      if (insertError?.code === '23505') {
        // First check whether the same idempotency key won the race.
        const concurrentAttempt = await findExistingAttempt();

        if (concurrentAttempt) {
          const sameRequest =
            concurrentAttempt.amount_kobo === amountKobo &&
            concurrentAttempt.method === dto.method &&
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

        // A different idempotency key may have created the active attempt.
        if (dto.orderId) {
          const activeOrderAttempt = await this.findActiveOrderAttempt(
            dto.orderId,
          );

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
        `Payment attempt creation failed: ${insertError?.message ?? 'No attempt row returned'}`,
      );

      throw new InternalServerErrorException(
        'Could not create payment attempt',
      );
    }

    let session: PaymentSession;

    try {
      session = await this.flutterwave.createPayment({
        reference,
        amountKobo,
        email: user.user.email,
        redirectUrl: 'chowlin://payment-callback',
        method: dto.method,
      });

      if (session.method !== dto.method) {
        throw new InternalServerErrorException(
          'Flutterwave returned an unexpected payment session',
        );
      }

      if (
        session.method === 'card' &&
        (
          typeof session.checkoutUrl !== 'string' ||
          !session.checkoutUrl.startsWith('https://')
        )
      ) {
        throw new InternalServerErrorException(
          'Flutterwave returned an invalid checkout URL',
        );
      }

      if (
        session.method === 'bank_transfer' &&
        (
          !session.accountNumber ||
          !session.bankName ||
          !session.orderRef ||
          !session.flwReference ||
          !session.expiresAt
        )
      ) {
        throw new InternalServerErrorException(
          'Flutterwave returned incomplete bank-transfer details',
        );
      }
    } catch (error) {
      // Only a definitive provider rejection marks the attempt failed.
      // Network errors, timeouts and uncertain responses remain initialized.
      if (error instanceof BadRequestException) {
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

    // Save the correct session fields for the selected payment method.
    const sessionUpdate =
      session.method === 'card'
        ? {
            checkout_url: session.checkoutUrl,
          }
        : {
            checkout_url: null,
            virtual_account_number: session.accountNumber,
            virtual_account_bank_name: session.bankName,
            virtual_account_name: session.accountName ?? null,
            virtual_account_note: session.note ?? null,
            virtual_account_order_ref: session.orderRef,
            virtual_account_flw_ref: session.flwReference,
            virtual_account_expires_at: session.expiresAt,
          };

    const { data: updatedAttempt, error: updateError } =
      await this.supabase.admin
        .from('payment_attempts')
        .update({
          ...sessionUpdate,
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
          updateError?.message ?? 'Attempt status changed before session was saved'
        }`,
      );

      throw new InternalServerErrorException(
        'Payment session could not be saved. The attempt remains unresolved.',
      );
    }

    return this.formatSessionResponse(session, reference);
  }

  /**
   * Retrieves the actual database status of a payment.
   * Only the authenticated payment owner can retrieve it.
   */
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
          'reference, order_id, amount_kobo, method, status, created_at, updated_at',
        )
        .eq('user_id', userId)
        .eq('provider', this.webhookProvider)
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
      createdAt: attempt.created_at,
      updatedAt: attempt.updated_at,
    };
  }

  /**
   * Restores the customer's latest unresolved Flutterwave payment.
   *
   * When orderId is supplied, only that order's payment is returned.
   * When orderId is omitted, only wallet top-ups are returned.
   *
   * This endpoint never creates a new payment attempt.
   */
  async getCurrentPayment(
    userId: string,
    orderId?: string,
  ) {
    let query = this.supabase.admin
      .from('payment_attempts')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', this.webhookProvider)
      .in('status', ['initialized', 'pending'])
      .order('created_at', { ascending: false })
      .limit(1);

    if (orderId) {
      query = query.eq('order_id', orderId);
    } else {
      // Wallet recovery must never return an order payment.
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
    eventId: string,
  ): Promise<string | null> {
    const now = new Date();
    const processingToken = randomUUID();

    const staleBefore = new Date(
      now.getTime() -
        this.webhookRecoveryMinutes * 60 * 1000,
    );

    // Atomically claim an unprocessed event.
    // A new token replaces an absent or expired claim.
    const { data, error } = await this.supabase.admin
      .from('payment_webhook_events')
      .update({
        processing_started_at: now.toISOString(),
        processing_token: processingToken,
      })
      .eq('provider', this.webhookProvider)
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
    eventId: string,
    processingToken: string,
  ): Promise<void> {
    const { error } = await this.supabase.admin
      .from('payment_webhook_events')
      .update({
        processing_started_at: null,
        processing_token: null,
      })
      .eq('provider', this.webhookProvider)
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
      .eq('provider', this.webhookProvider)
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
    if (
      !this.flutterwave.verifyWebhookSignature(
        payload,
        signature,
      )
    ) {
      this.logger.warn('Invalid Flutterwave webhook signature');

      return { status: 'ignored' };
    }

    const rawEventId =
      payload?.data?.id ?? payload?.txRef;

    const eventStatus =
      payload?.data?.status ?? 'unknown';

    // Include the transaction status in the event identity.
    // Retries of the same status are deduplicated, while a later
    // successful notification for the same transaction is processed.
    const eventId =
      rawEventId !== undefined && rawEventId !== null
        ? `${String(rawEventId)}:${String(eventStatus)}`
        : '';

    if (!eventId) {
      this.logger.warn(
        'Webhook received without an event ID',
      );

      return { status: 'ignored' };
    }

    // Store the event. The unique constraint prevents duplicate rows.
    const { error: insertError } =
      await this.supabase.admin
        .from('payment_webhook_events')
        .insert({
          provider: this.webhookProvider,
          event_id: eventId,
          payload,
          processed: false,
        });

    if (
      insertError &&
      insertError.code !== '23505'
    ) {
      this.logger.error(
        `Webhook save failed: ${insertError.message}`,
      );

      throw new InternalServerErrorException(
        'Could not record webhook',
      );
    }

    const processingToken =
      await this.claimWebhookEvent(eventId);

    if (!processingToken) {
      const { data: existing, error: lookupError } =
        await this.supabase.admin
          .from('payment_webhook_events')
          .select('processed')
          .eq('provider', this.webhookProvider)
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

      // Another handler owns this event.
      // Return 503 so the provider can retry if necessary.
      throw new ServiceUnavailableException(
        'Webhook event is currently being processed',
      );
    }

    try {
      if (payload?.data?.status === 'successful') {
        if (!payload?.data?.id) {
          this.logger.warn(
            'Successful webhook without a transaction ID',
          );

          await this.completeWebhookEvent(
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
          if (verification.retryable) {
            this.logger.warn(
              `Temporary verification failure for webhook ${eventId}: ${verification.reason}`,
            );

            throw new ServiceUnavailableException(
              'Payment verification is temporarily unavailable',
            );
          }

          this.logger.error(
            `Permanent verification failure for webhook ${eventId}: ${verification.reason}`,
          );

          await this.completeWebhookEvent(
            eventId,
            processingToken,
          );

          return { status: 'rejected' };
        }

        // Confirm using the independently verified payment method.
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
              `Payment ${verification.reference} rejected: ${error.message}`,
            );

            await this.completeWebhookEvent(
              eventId,
              processingToken,
            );

            return { status: 'rejected' };
          }

          this.logger.error(
            `confirm_payment failed: ${error.message}`,
          );

          throw new InternalServerErrorException(
            'Could not confirm payment',
          );
        }

        this.logger.log(
          `Payment ${verification.reference}: ${
            (data as { status?: string })?.status
          }`,
        );
      }

      // Non-success events are recorded as processed.
      await this.completeWebhookEvent(
        eventId,
        processingToken,
      );

      return { status: 'success' };
    } catch (error) {
      await this.releaseWebhookClaim(
        eventId,
        processingToken,
      );

      throw error;
    }
  }
}
