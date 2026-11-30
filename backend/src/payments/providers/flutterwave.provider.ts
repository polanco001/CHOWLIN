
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

  private readonly baseUrl = 'https://api.flutterwave.com/v3';

  constructor(private readonly config: ConfigService) {
    this.secretKey = this.config.getOrThrow<string>('FLW_SECRET_KEY');
    this.webhookHash = this.config.getOrThrow<string>('FLW_WEBHOOK_HASH');
  }

  async createPayment(
    input: CreatePaymentInput,
  ): Promise<PaymentSession> {
    if (input.method === 'card') {
      return this.createCardPayment(input);
    }

    if (input.method === 'bank_transfer') {
      return this.createBankTransferPayment(input);
    }

    throw new BadRequestException(
      'Unsupported Flutterwave payment method',
    );
  }

  private async createCardPayment(
    input: CreatePaymentInput,
  ): Promise<PaymentSession> {
    const data = await this.requestFlutterwave(
      `${this.baseUrl}/payments`,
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
          payment_options: 'card',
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

    const checkoutUrl = data?.data?.link;

    if (
      typeof checkoutUrl !== 'string' ||
      !checkoutUrl.startsWith('https://')
    ) {
      throw new InternalServerErrorException(
        'Flutterwave returned an invalid checkout URL',
      );
    }

    return {
      method: 'card',
      checkoutUrl,
    };
  }

  private async createBankTransferPayment(
    input: CreatePaymentInput,
  ): Promise<PaymentSession> {
    if (
      !Number.isSafeInteger(input.amountKobo) ||
      input.amountKobo <= 0 ||
      input.amountKobo % 100 !== 0
    ) {
      throw new BadRequestException(
        'Bank transfer amount must be a valid whole-Naira amount',
      );
    }

    const amountNaira = input.amountKobo / 100;

    const data = await this.requestFlutterwave(
      `${this.baseUrl}/virtual-account-numbers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          email: input.email,
          currency: 'NGN',
          amount: amountNaira,
          tx_ref: input.reference,
          is_permanent: false,
          expires: '3600',
        }),
        signal: AbortSignal.timeout(15000),
      },
    );

    const account = data?.data;

    if (
      account?.response_code !== '02' ||
      typeof account?.account_number !== 'string' ||
      typeof account?.bank_name !== 'string' ||
      typeof account?.order_ref !== 'string' ||
      typeof account?.flw_ref !== 'string'
    ) {
      this.logger.error(
        'Flutterwave returned incomplete virtual-account details',
      );

      throw new InternalServerErrorException(
        'Flutterwave did not return valid bank-transfer details',
      );
    }

    const expiresAt = this.parseFlutterwaveExpiry(
      account.expiry_date,
    );

    if (!expiresAt) {
      throw new InternalServerErrorException(
        'Flutterwave returned an invalid virtual-account expiry date',
      );
    }

    return {
      method: 'bank_transfer',
      accountNumber: account.account_number,
      bankName: account.bank_name,
      note:
        typeof account.note === 'string'
          ? account.note
          : undefined,
      orderRef: account.order_ref,
      flwReference: account.flw_ref,
      expiresAt,
    };
  }

  private parseFlutterwaveExpiry(
    value: unknown,
  ): string | null {
    if (typeof value !== 'string' || !value.trim()) {
      return null;
    }

    let normalized = value.trim();

    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(normalized)) {
      normalized =
        normalized.replace(' ', 'T') + '+01:00';
    }

    const timestamp = new Date(normalized);

    if (Number.isNaN(timestamp.getTime())) {
      return null;
    }

    return timestamp.toISOString();
  }

  private async requestFlutterwave(
    url: string,
    options: RequestInit,
  ): Promise<any> {
    let response: Response;

    try {
      response = await fetch(url, options);
    } catch (error) {
      this.logger.error(
        `Flutterwave request failed: ${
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
        `Flutterwave request rejected: HTTP ${response.status}`,
      );

      throw new BadRequestException(
        data?.message || 'Flutterwave request failed',
      );
    }

    return data;
  }

  /**
   * Converts Flutterwave's verified transaction into Chowlin's
   * standard verified-payment response.
   */
  private parseVerifiedTransaction(
    transaction: any,
    expectedReference: string,
    expectedProviderReference?: string,
  ): VerifiedPayment {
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

    const amountNaira = Number(transaction.amount);
    const amountKobo = Math.round(amountNaira * 100);

    if (
      !Number.isSafeInteger(amountKobo) ||
      amountKobo <= 0 ||
      String(transaction.tx_ref) !== expectedReference ||
      (
        expectedProviderReference !== undefined &&
        String(transaction.id) !== expectedProviderReference
      )
    ) {
      return {
        isSuccessful: false,
        retryable: false,
        reason: 'Flutterwave transaction details do not match the payment',
      };
    }

    let method: PaymentMethod;

    if (transaction.payment_type === 'card') {
      method = 'card';
    } else if (
      transaction.payment_type === 'bank_transfer' ||
      transaction.payment_type === 'banktransfer' ||
      transaction.payment_type === 'account'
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

  /**
   * Verifies a transaction using Flutterwave's transaction ID.
   * This remains available for webhook verification.
   */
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
        `${this.baseUrl}/transactions/${encodeURIComponent(providerReference)}/verify`,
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

    return this.parseVerifiedTransaction(
      data?.data,
      String(data?.data?.tx_ref ?? ''),
      providerReference,
    );
  }

  /**
   * Verifies a payment using Chowlin's own reference (tx_ref).
   *
   * This is used by the background payment checker when a webhook
   * has not yet supplied Flutterwave's transaction ID.
   */
  async verifyPaymentByReference(
    reference: string,
  ): Promise<VerifiedPayment> {
    if (
      typeof reference !== 'string' ||
      !reference.trim()
    ) {
      return {
        isSuccessful: false,
        retryable: false,
        reason: 'Invalid Chowlin payment reference',
      };
    }

    const normalizedReference = reference.trim();

    let response: Response;

    try {
      const url = new URL(
        `${this.baseUrl}/transactions/verify_by_reference`,
      );

      url.searchParams.set('tx_ref', normalizedReference);

      response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      this.logger.warn(
        `Flutterwave reference verification failed for ${normalizedReference}: ${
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
        'Could not read Flutterwave reference verification response',
      );
    }

    // A reference may not have a completed transaction yet.
    // Treat that as unresolved, not as a failed payment.
    if (!response.ok || data?.status !== 'success') {
      const message = String(data?.message ?? '').toLowerCase();

      if (
        response.status === 404 ||
        message.includes('not found') ||
        message.includes('no transaction')
      ) {
        return {
          isSuccessful: false,
          retryable: true,
          reason: 'Flutterwave has not found a completed transaction yet',
        };
      }

      return {
        isSuccessful: false,
        retryable: false,
        reason: 'Flutterwave could not verify this payment reference',
      };
    }

    return this.parseVerifiedTransaction(
      data?.data,
      normalizedReference,
    );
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
