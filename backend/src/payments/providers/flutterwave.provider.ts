import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IPaymentProvider, CreatePaymentInput, PaymentSession, VerifiedPayment } from './payment-provider.interface';

@Injectable()
export class FlutterwaveProvider implements IPaymentProvider {
  private readonly logger = new Logger(FlutterwaveProvider.name);
  private readonly secretKey: string;
  private readonly webhookHash: string;

  constructor(private config: ConfigService) {
    this.secretKey = this.config.getOrThrow('FLW_SECRET_KEY');
    this.webhookHash = this.config.getOrThrow('FLW_WEBHOOK_HASH');
  }

  async createPayment(input: CreatePaymentInput): Promise<PaymentSession> {
    try {
      const response = await fetch('https://api.flutterwave.com/v3/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tx_ref: input.reference,
          amount: input.amountKobo / 100, // Flutterwave expects Naira, not Kobo
          currency: 'NGN',
          redirect_url: input.redirectUrl,
          customer: { email: input.email },
          customizations: {
            title: 'Chowlin Payment',
            description: 'Payment for food delivery',
          },
        }),
      });

      const data = await response.json();
      if (data.status !== 'success') {
        throw new BadRequestException(data.message || 'Flutterwave init failed');
      }

      return { checkoutUrl: data.data.link };
    } catch (error) {
      this.logger.error('Flutterwave create error:', error);
      throw new BadRequestException('Could not initialize payment with Flutterwave');
    }
  }

  async verifyPayment(providerReference: string): Promise<VerifiedPayment> {
    try {
      const response = await fetch(`https://api.flutterwave.com/v3/transactions/${providerReference}/verify`, {
        headers: { Authorization: `Bearer ${this.secretKey}` },
      });
      const data = await response.json();

      if (data.status !== 'success' || data.data.status !== 'successful') {
        return { isSuccessful: false } as VerifiedPayment;
      }

      return {
        isSuccessful: true,
        amountKobo: Math.round(data.data.amount * 100), // Convert Naira back to Kobo
        currency: data.data.currency,
        reference: data.data.tx_ref,
        providerReference: data.data.id.toString(),
      };
    } catch (error) {
      this.logger.error('Flutterwave verify error:', error);
      return { isSuccessful: false } as VerifiedPayment;
    }
  }

  verifyWebhookSignature(payload: any, signature: string): boolean {
    // Flutterwave sends the secret hash in the 'verif-hash' header
    return signature === this.webhookHash;
  }
}