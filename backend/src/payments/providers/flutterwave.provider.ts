
import {
  Injectable,
  Logger,
  BadRequestException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import {
  IPaymentProvider,
  CreatePaymentInput,
  PaymentSession,
  VerifiedPayment,
  PaymentMethod,
} from './payment-provider.interface';

@Injectable()
export class FlutterwaveProvider implements IPaymentProvider {
  private readonly logger = new Logger(FlutterwaveProvider.name);

  private readonly secretKey: string;
  private readonly webhookHash: string;

  constructor(private readonly config: ConfigService) {
    this.secretKey = this.config.getOrThrow<string>('FLW_SECRET_KEY');
    this.webhookHash = this.config.getOrThrow<string>('FLW_WEBHOOK_HASH');
  }

  async createPayment(
    input: CreatePaymentInput,
  ): Promise<PaymentSession> {
    if (
      input.method !== 'card' &&
      input.method !== 'bank_transfer'
    ) {
      throw new BadRequestException(
        'Unsupported Flutterwave payment method',
      );
    }

    let response: Response;

    try {
      const paymentOption =
        input.method === 'bank_transfer' ? 'banktransfer' : 'card';

      response = await fetch(
        'https://api.flutterwave.com/v3/payments',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            tx_ref: input.reference,
            amount: input.amountKobo / 100,
            currency: 'NGN',
            redirect_url: input.redirectUrl,
            payment_options: paymentOption,
            customer: {
              email: input.email,
            },
            customizations: {
              title: 'Chowlin Payment',
              description: 'Payment for food delivery',
            },
          }),
          signal: AbortSignal.timeout(15000),
        },
      );
    } catch (error) {
      this.logger.error(
        `Flutterwave initialization request failed: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );

      throw new ServiceUnavailableException(
        'Flutterwave is temporarily unavailable',
      );
    }

    if (
      response.status === 408 ||
      response.status === 429 ||
      response.status >= 500
    ) {
      throw new ServiceUnavailableException(
        'Flutterwave is temporarily unavailable',
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new InternalServerErrorException(
        'Flutterwave configuration error',
      );
    }

    let data: any;

    try {
      data = await response.json();
    } catch {
      throw new ServiceUnavailableException(
        'Invalid response from Flutterwave',
      );
    }

    if (!response.ok || data?.status !== 'success') {
      this.logger.error(
        `Flutterwave initialization rejected: HTTP ${response.status}`,
      );

      throw new BadRequestException(
        data?.message || 'Flutterwave payment initialization failed',
      );
    }

    const checkoutUrl = data?.data?.link;

    if (
      typeof checkoutUrl !== 'string' ||
      !checkoutUrl.startsWith('https://')
    ) {
      throw new InternalServerErrorException(
        'Flutterwave returned an invalid checkout URL',
      );
    }

    return { checkoutUrl };
  }

  async verifyPayment(
    providerReference: string,
  ): Promise<VerifiedPayment> {
    if (!/^\d+$/.test(providerReference)) {
      return {
        isSuccessful: false,
        retryable: false,
        reason: 'Invalid Flutterwave transaction ID',
      };
    }

    let response: Response;

    try {
      response = await fetch(
        `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(providerReference)}/verify`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
          },
          signal: AbortSignal.timeout(15000),
        },
      );
    } catch (error) {
      this.logger.error(
        `Flutterwave verification request failed: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );

      throw new ServiceUnavailableException(
        'Flutterwave verification is temporarily unavailable',
      );
    }

    if (
      response.status === 408 ||
      response.status === 429 ||
      response.status >= 500
    ) {
      throw new ServiceUnavailableException(
        'Flutterwave verification is temporarily unavailable',
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new InternalServerErrorException(
        'Flutterwave verification configuration error',
      );
    }

    let data: any;

    try {
      data = await response.json();
    } catch {
      throw new ServiceUnavailableException(
        'Could not read Flutterwave verification response',
      );
    }

    if (!response.ok || data?.status !== 'success') {
      return {
        isSuccessful: false,
        retryable: false,
        reason: 'Flutterwave rejected the transaction verification',
      };
    }

    const transaction = data?.data;

    if (
      transaction?.status !== 'successful' ||
      transaction?.currency !== 'NGN'
    ) {
      return {
        isSuccessful: false,
        retryable: transaction?.status === 'pending',
        reason: 'Transaction is not successfully completed in NGN',
      };
    }

    const amountKobo = Math.round(
      Number(transaction.amount) * 100,
    );

    if (
      !Number.isSafeInteger(amountKobo) ||
      amountKobo <= 0 ||
      !transaction.tx_ref ||
      String(transaction.id) !== providerReference
    ) {
      return {
        isSuccessful: false,
        retryable: false,
        reason: 'Flutterwave transaction details are invalid',
      };
    }

    let method: PaymentMethod;

    if (transaction.payment_type === 'card') {
      method = 'card';
    } else if (
      transaction.payment_type === 'bank_transfer' ||
      transaction.payment_type === 'banktransfer'
    ) {
      method = 'bank_transfer';
    } else {
      return {
        isSuccessful: false,
        retryable: false,
        reason: 'Unsupported Flutterwave payment method',
      };
    }

    return {
      isSuccessful: true,
      amountKobo,
      currency: transaction.currency,
      reference: String(transaction.tx_ref),
      providerReference: String(transaction.id),
      method,
    };
  }

  verifyWebhookSignature(
    payload: any,
    signature: string,
  ): boolean {
    if (!signature) {
      return false;
    }

    const received = Buffer.from(signature);
    const expected = Buffer.from(this.webhookHash);

    return (
      received.length === expected.length &&
      timingSafeEqual(received, expected)
    );
  }
}
