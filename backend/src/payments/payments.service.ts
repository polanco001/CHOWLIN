import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { FlutterwaveProvider } from './providers/flutterwave.provider';
import { InitializePaymentDto } from './payments.dto';
import { randomUUID } from 'crypto';
import { timingSafeEqual } from 'crypto';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly flutterwave: FlutterwaveProvider,
  ) {}

  async initializePayment(userId: string, dto: InitializePaymentDto) {
    const { data: user } = await this.supabase.admin.auth.admin.getUserById(userId);
    if (!user?.user?.email) throw new BadRequestException('User email not found');

    let amountKobo = dto.amountKobo;
    if (dto.orderId) {
      const { data: order } = await this.supabase.admin
        .from('orders')
        .select('total_kobo, customer_id, status')
        .eq('id', dto.orderId)
        .single();

      if (!order || order.customer_id !== userId) throw new BadRequestException('Order not found');
      if (order.status !== 'pending_payment') throw new BadRequestException('Order is not awaiting payment');
      amountKobo = order.total_kobo;
    }

    const reference = `CHW-${randomUUID()}`;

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

    const session = await this.flutterwave.createPayment({
      reference,
      amountKobo,
      email: user.user.email,
      redirectUrl: `chowlin://payment-callback`,
    });

    await this.supabase.admin
      .from('payment_attempts')
      .update({ checkout_url: session.checkoutUrl, status: 'pending' })
      .eq('id', attempt.id);

    return { checkoutUrl: session.checkoutUrl, reference };
  }

  async handleFlutterwaveWebhook(signature: string, payload: any) {
    // 1. Timing-safe signature verification (Audit #6)
    const expectedHash = process.env.FLW_WEBHOOK_HASH || '';
    const receivedHash = signature || '';
    
    if (expectedHash.length !== receivedHash.length || !timingSafeEqual(Buffer.from(expectedHash), Buffer.from(receivedHash))) {
      this.logger.warn('Invalid Flutterwave webhook signature');
      return { status: 'ignored' };
    }

    const eventId = payload.data?.id?.toString() || payload.txRef;
    if (!eventId) return { status: 'ignored' };

    // 2. Idempotency check (Audit #3) - Insert first, let DB constraint handle duplicates
    try {
      await this.supabase.admin.from('payment_webhook_events').insert({
        provider: 'flutterwave',
        event_id: eventId,
        payload,
        processed: false,
      });
    } catch (err: any) {
      if (err.code === '23505') {
        this.logger.log(`Webhook event ${eventId} already processed.`);
        return { status: 'already_processed' };
      }
      this.logger.error('Failed to save webhook event:', err);
      return { status: 'error' };
    }

    // 3. Process if successful
    if (payload.data?.status === 'successful') {
      // Verify currency (Audit #6)
      if (payload.data?.currency !== 'NGN') {
         this.logger.error(`Invalid currency: ${payload.data?.currency}`);
         return { status: 'failed_currency' };
      }

      const verification = await this.flutterwave.verifyPayment(payload.data.id.toString());

      if (!verification.isSuccessful) {
        this.logger.error('Webhook said success, but verification failed!');
        return { status: 'failed_verification' };
      }

      const { data: attempt } = await this.supabase.admin
        .from('payment_attempts')
        .select('*')
        .eq('reference', verification.reference)
        .single();

      if (!attempt) return { status: 'attempt_not_found' };

      if (verification.amountKobo !== attempt.amount_kobo) {
        this.logger.error(`Amount mismatch! Expected ${attempt.amount_kobo}, got ${verification.amountKobo}`);
        return { status: 'amount_mismatch' };
      }

      // 4. ATOMIC TRANSACTION (Audit #1 and #2)
      const { error: rpcError } = await this.supabase.admin.rpc('confirm_payment', {
        p_attempt_id: attempt.id,
        p_provider_reference: verification.providerReference,
      });

      if (rpcError) {
        this.logger.error(`confirm_payment failed: ${rpcError.message}`);
        return { status: 'transaction_failed' };
      }
    }

    await this.supabase.admin
      .from('payment_webhook_events')
      .update({ processed: true })
      .eq('event_id', eventId);
      
    return { status: 'success' };
  }
}