import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { FlutterwaveProvider } from './providers/flutterwave.provider';
import { InitializePaymentDto } from './payments.dto';
import { randomUUID } from 'crypto';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly flutterwave: FlutterwaveProvider,
  ) {}

  async initializePayment(userId: string, dto: InitializePaymentDto) {
    // 1. Get user email
    const { data: user } = await this.supabase.admin.auth.admin.getUserById(
      userId,
    );
    if (!user?.user?.email) throw new BadRequestException('User email not found');

    // 2. If orderId provided, verify the order belongs to the user and calculate amount
    let amountKobo = dto.amountKobo;
    if (dto.orderId) {
      const { data: order } = await this.supabase.admin
        .from('orders')
        .select('total_kobo, customer_id, status')
        .eq('id', dto.orderId)
        .single();

      if (!order || order.customer_id !== userId)
        throw new NotFoundException('Order not found');
      if (order.status !== 'pending_payment')
        throw new BadRequestException('Order is not awaiting payment');

      amountKobo = order.total_kobo; // Backend overrides the amount to prevent tampering
    }

    // 3. Create a unique reference
    const reference = `CHW-${randomUUID()}`;

    // 4. Create the payment attempt in the DB
    const { data: attempt, error } = await this.supabase.admin
      .from('payment_attempts')
      .insert({
        user_id: userId,
        order_id: dto.orderId,
        provider: dto.provider,
        reference,
        amount_kobo: amountKobo,
        status: 'initialized',
      })
      .select()
      .single();

    if (error) throw new BadRequestException('Could not create payment attempt');

    // 5. Call the provider (Only Flutterwave for now)
    const session = await this.flutterwave.createPayment({
      reference,
      amountKobo,
      email: user.user.email,
      redirectUrl: `chowlin://payment-callback`,
    });

    // 6. Save the checkout URL
    await this.supabase.admin
      .from('payment_attempts')
      .update({ checkout_url: session.checkoutUrl, status: 'pending' })
      .eq('id', attempt.id);

    return { checkoutUrl: session.checkoutUrl, reference };
  }

  async handleFlutterwaveWebhook(signature: string, payload: any) {
    // 1. Verify signature
    if (!this.flutterwave.verifyWebhookSignature(payload, signature)) {
      this.logger.warn('Invalid Flutterwave webhook signature');
      return { status: 'ignored' };
    }

    // 2. Check for duplicate events (Idempotency)
    const eventId = payload.data?.id?.toString() || payload.txRef;
    if (!eventId) return { status: 'ignored' };

    const { data: existingEvent } = await this.supabase.admin
      .from('payment_webhook_events')
      .select('id')
      .eq('event_id', eventId)
      .single();

    if (existingEvent) return { status: 'already_processed' };

    // 3. Save the event
    await this.supabase.admin.from('payment_webhook_events').insert({
      provider: 'flutterwave',
      event_id: eventId,
      payload,
      processed: false,
    });

    // 4. If successful, verify the payment independently
    if (payload.data?.status === 'successful') {
      const verification = await this.flutterwave.verifyPayment(
        payload.data.id.toString(),
      );

      if (!verification.isSuccessful) {
        this.logger.error('Webhook said success, but verification failed!');
        return { status: 'failed_verification' };
      }

      // 5. Find the payment attempt
      const { data: attempt } = await this.supabase.admin
        .from('payment_attempts')
        .select('*')
        .eq('reference', verification.reference)
        .single();

      if (!attempt) return { status: 'attempt_not_found' };
      if (attempt.status === 'succeeded') return { status: 'already_credited' };

      // 6. Verify amount matches exactly (in Kobo)
      if (verification.amountKobo !== attempt.amount_kobo) {
        this.logger.error(
          `Amount mismatch! Expected ${attempt.amount_kobo}, got ${verification.amountKobo}`,
        );
        return { status: 'amount_mismatch' };
      }

      // 7. SUCCESS! Mark attempt as succeeded
      await this.supabase.admin
        .from('payment_attempts')
        .update({ status: 'succeeded' })
        .eq('id', attempt.id);

      // 8. Process the Money (Order vs Top-up)
      if (attempt.order_id) {
        // IT'S AN ORDER PAYMENT
        const v_deadline = new Date(Date.now() + 5 * 60000).toISOString();

        // Update Order Status
        await this.supabase.admin
          .from('orders')
          .update({
            status: 'awaiting_vendor',
            paid_at: new Date().toISOString(),
            vendor_deadline_at: v_deadline,
          })
          .eq('id', attempt.order_id);

        // Generate Delivery Code
        const v_delivery_code =
          'CHW-' +
          Math.random().toString(36).substring(2, 6).toUpperCase() +
          '-' +
          String.fromCharCode(65 + Math.floor(Math.random() * 26)) +
          String.fromCharCode(65 + Math.floor(Math.random() * 26));

        await this.supabase.admin.from('order_delivery_codes').insert({
          order_id: attempt.order_id,
          code: v_delivery_code,
        });

        // Record in Payments Ledger
        await this.supabase.admin.from('payments').insert({
          user_id: attempt.user_id,
          order_id: attempt.order_id,
          purpose: 'order',
          provider: 'flutterwave',
          method: 'card',
          amount_kobo: attempt.amount_kobo,
          status: 'succeeded',
          confirmed_at: new Date().toISOString(),
          provider_reference: verification.providerReference,
        });
      } else {
        // IT'S A WALLET TOP-UP
        await this.supabase.admin.rpc('wallet_apply', {
          p_user_id: attempt.user_id,
          p_amount_kobo: attempt.amount_kobo,
          p_type: 'topup',
          p_reference: attempt.reference,
          p_order_id: null,
          p_counterparty_id: null,
          p_note: 'Wallet Top-up (Flutterwave)',
        });
      }
    }

    await this.supabase.admin
      .from('payment_webhook_events')
      .update({ processed: true })
      .eq('event_id', eventId);
    return { status: 'success' };
  }
}