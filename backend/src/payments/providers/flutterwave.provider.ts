
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import {
  CreatePaymentInput,
  IPaymentProvider,
  PaymentMethod,
  PaymentSession,
  VerifiedPayment,
} from './payment-provider.interface';

@Injectable()
export class FlutterwaveProvider implements IPaymentProvider {
  private readonly logger = new Logger(FlutterwaveProvider.name);
  private readonly baseUrl = 'https://api.flutterwave.com/v3';
  private readonly secretKey: string;
  private readonly webhookHash: string;

  private readonly paymentOptions =
    'card, banktransfer, ussd, opay, internetbanking';

  constructor(private readonly configService: ConfigService) {
    this.secretKey =
      this.configService.get<string>('FLW_SECRET_KEY') ?? '';

    this.webhookHash =
      this.configService.get<string>('FLW_WEBHOOK_HASH') ?? '';

    if (!this.secretKey) {
      this.logger.warn('FLW_SECRET_KEY is not configured');
    }

    if (!this.webhookHash) {
      this.logger.warn('FLW_WEBHOOK_HASH is not configured');
    }
  }

  async createPayment(
    input: CreatePaymentInput,
  ): Promise<PaymentSession> {
    if (!this.secretKey) {
      throw new Error('Flutterwave secret key is not configured');
    }

    if (input.method !== 'hosted_checkout') {
      throw new Error('Unsupported Flutterwave checkout method');
    }

    if (
      !Number.isSafeInteger(input.amountKobo) ||
      input.amountKobo < 100
    ) {
      throw new Error('Invalid payment amount');
    }

    const amountNaira = input.amountKobo / 100;

    const response = await this.requestFlutterwave(
      '/payments',
      'POST',
      {
        tx_ref: input.reference,
        amount: amountNaira,
        currency: 'NGN',
        redirect_url: input.redirectUrl,
        payment_options: this.paymentOptions,
        customer: {
          email: input.email,
        },
        customizations: {
          title: 'Chowlin',
          description: 'Payment for Chowlin',
        },
      },
    );

    const checkoutUrl = response?.data?.link;

    if (
      response?.status !== 'success' ||
      typeof checkoutUrl !== 'string' ||
      !checkoutUrl.startsWith('https://')
    ) {
      this.logger.error(
        'Flutterwave did not return a valid hosted checkout link',
      );

      throw new Error(
        response?.message || 'Unable to create Flutterwave checkout',
      );
    }

    return {
      method: 'hosted_checkout',
      checkoutUrl,
    };
  }

  async verifyPayment(
    providerReference: string,
  ): Promise<VerifiedPayment> {
    if (!providerReference || !/^\d+$/.test(providerReference)) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Invalid Flutterwave transaction ID',
      };
    }

    try {
      const response = await this.requestFlutterwave(
        `/transactions/${encodeURIComponent(providerReference)}/verify`,
        'GET',
      );

      return this.parseVerifiedTransaction(
        response,
        providerReference,
      );
    } catch (error) {
      this.logger.error(
        'Flutterwave transaction verification failed',
        error instanceof Error ? error.stack : String(error),
      );

      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'unknown',
        reason: 'Unable to verify Flutterwave transaction',
      };
    }
  }

  async verifyPaymentByReference(
    reference: string,
  ): Promise<VerifiedPayment> {
    if (!reference) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Payment reference is required',
      };
    }

    try {
      const response = await this.requestFlutterwave(
        `/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`,
        'GET',
      );

      const transaction = response?.data;

      const providerReference =
        transaction?.id !== undefined && transaction?.id !== null
          ? String(transaction.id)
          : '';

      return this.parseVerifiedTransaction(
        response,
        providerReference,
        reference,
      );
    } catch (error) {
      this.logger.error(
        'Flutterwave reference verification failed',
        error instanceof Error ? error.stack : String(error),
      );

      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'unknown',
        reason: 'Unable to verify Flutterwave payment reference',
      };
    }
  }

  verifyWebhookSignature(
    payload: any,
    signature: string,
  ): boolean {
    if (!this.webhookHash || !signature) {
      return false;
    }

    try {
      const received = Buffer.from(signature, 'utf8');
      const expected = Buffer.from(this.webhookHash, 'utf8');

      if (received.length !== expected.length) {
        return false;
      }

      return timingSafeEqual(received, expected);
    } catch {
      return false;
    }
  }

  private parseVerifiedTransaction(
    response: any,
    expectedProviderReference: string,
    expectedReference?: string,
  ): VerifiedPayment {
    if (response?.status !== 'success' || !response?.data) {
      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'unknown',
        reason:
          response?.message || 'Flutterwave verification was unsuccessful',
      };
    }

    const transaction = response.data;

    const transactionStatus = String(
      transaction.status ?? '',
    ).toLowerCase();

    if (transactionStatus !== 'successful') {
      if (transactionStatus === 'pending') {
        return {
          isSuccessful: false,
          retryable: true,
          outcome: 'pending',
          reason: 'Flutterwave transaction is still pending',
        };
      }

      if (
        transactionStatus === 'failed' ||
        transactionStatus === 'cancelled' ||
        transactionStatus === 'canceled'
      ) {
        return {
          isSuccessful: false,
          retryable: false,
          outcome: 'terminal',
          reason: `Flutterwave transaction is ${transactionStatus}`,
        };
      }

      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'unknown',
        reason: `Flutterwave returned an unrecognized transaction status: ${transactionStatus || 'empty'}`,
      };
    }

    const providerReference =
      transaction.id !== undefined && transaction.id !== null
        ? String(transaction.id)
        : '';

    if (
      !providerReference ||
      providerReference !== expectedProviderReference
    ) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Flutterwave transaction ID does not match',
      };
    }

    const reference = String(transaction.tx_ref ?? '');

    if (!reference) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Flutterwave payment reference is missing',
      };
    }

    if (expectedReference && reference !== expectedReference) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Flutterwave payment reference does not match',
      };
    }

    const currency = String(
      transaction.currency ?? '',
    ).toUpperCase();

    if (currency !== 'NGN') {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Flutterwave transaction currency is not NGN',
      };
    }

    const amount = Number(transaction.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Flutterwave transaction amount is invalid',
      };
    }

    const amountKobo = Math.round(amount * 100);

    const method = this.parsePaymentMethod(
      transaction.payment_type,
    );

    if (!method) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Flutterwave payment method is not supported by Chowlin',
      };
    }

    return {
      isSuccessful: true,
      amountKobo,
      currency,
      reference,
      providerReference,
      method,
    };
  }

  private parsePaymentMethod(
    providerMethod: unknown,
  ): PaymentMethod | null {
    const method = String(providerMethod ?? '')
      .toLowerCase()
      .replace(/[\s-]/g, '_');

    switch (method) {
      case 'card':
        return 'card';

      case 'bank_transfer':
      case 'banktransfer':
        return 'bank_transfer';

      case 'ussd':
        return 'ussd';

      case 'internetbanking':
      case 'internet_banking':
        return 'internetbanking';

      case 'opay':
        return 'opay';

      default:
        return null;
    }
  }

  private async requestFlutterwave(
    path: string,
    method: 'GET' | 'POST',
    body?: Record<string, unknown>,
  ): Promise<any> {
    if (!this.secretKey) {
      throw new Error('Flutterwave secret key is not configured');
    }

    const controller = new AbortController();

    const timeout = setTimeout(() => {
      controller.abort();
    }, 30000);

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });

      const responseText = await response.text();

      let data: any;

      try {
        data = responseText ? JSON.parse(responseText) : {};
      } catch {
        throw new Error('Flutterwave returned an invalid response');
      }

      if (!response.ok) {
        const message =
          data?.message ||
          data?.error ||
          `Flutterwave request failed with HTTP ${response.status}`;

        this.logger.error(`Flutterwave API error: ${message}`);

        throw new Error(message);
      }

      return data;
    } finally {
      clearTimeout(timeout);
    }
  }
}
