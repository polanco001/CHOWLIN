
import {
  BadRequestException,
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

      if (
        existing.status === 'pending' &&
        existing.checkout_url
      ) {
        return {
          checkoutUrl: existing.checkout_url,
          reference: existing.reference,
        };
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
      // Handle a concurrent request using the same idempotency key.
      if (insertError?.code === '23505') {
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

          if (
            concurrentAttempt.status === 'pending' &&
            concurrentAttempt.checkout_url
          ) {
            return {
              checkoutUrl: concurrentAttempt.checkout_url,
              reference: concurrentAttempt.reference,
            };
          }

          throw new ServiceUnavailableException(
            'This payment attempt is already being processed or remains unresolved.',
          );
        }
      }

      this.logger.error(
        `Payment attempt creation failed: ${insertError?.message}`,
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

      if (
        !session?.checkoutUrl ||
        !session.checkoutUrl.startsWith('https://')
      ) {
        throw new InternalServerErrorException(
          'Flutterwave returned an invalid checkout URL',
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

    // Save the checkout URL and move the attempt to pending.
    const { error: updateError } =
      await this.supabase.admin
        .from('payment_attempts')
        .update({
          checkout_url: session.checkoutUrl,
          status: 'pending',
          updated_at: new Date().toISOString(),
        })
        .eq('id', attempt.id)
        .eq('status', 'initialized');

    if (updateError) {
      this.logger.error(
        `Payment session save failed: ${updateError.message}`,
      );

      throw new InternalServerErrorException(
        'Payment session could not be saved. The attempt remains unresolved.',
      );
    }

    return {
      checkoutUrl: session.checkoutUrl,
      reference,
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

    const eventId =
      rawEventId !== undefined && rawEventId !== null
        ? String(rawEventId)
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
