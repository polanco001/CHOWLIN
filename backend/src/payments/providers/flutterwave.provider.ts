
import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import {
  CreatePaymentInput,
  IPaymentProvider,
  PaymentMethod,
  PaymentSession,
  VerifiedPayment,
} from './payment-provider.interface';

class FlutterwaveApiError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'FlutterwaveApiError';
  }
}

@Injectable()
export class FlutterwaveProvider implements IPaymentProvider {
  private readonly logger = new Logger(FlutterwaveProvider.name);
  private readonly baseUrl = 'https://api.flutterwave.com/v3';
  private readonly checkoutHost = 'checkout.flutterwave.com';

  private readonly secretKey: string;
  private readonly webhookHash: string;

  private readonly paymentOptions =
    'card, banktransfer, ussd, opay, internetbanking';

  constructor(private readonly configService: ConfigService) {
    this.secretKey =
      this.configService.get<string>('FLW_SECRET_KEY')?.trim() ?? '';

    this.webhookHash =
      this.configService.get<string>('FLW_WEBHOOK_HASH')?.trim() ?? '';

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
      throw new ServiceUnavailableException(
        'Flutterwave credentials are not configured',
      );
    }

    if (input.method !== 'hosted_checkout') {
      throw new BadRequestException(
        'Unsupported Flutterwave checkout method',
      );
    }

    if (
      !Number.isSafeInteger(input.amountKobo) ||
      input.amountKobo < 100
    ) {
      throw new BadRequestException('Invalid payment amount');
    }

    const amountNaira = this.koboToNaira(input.amountKobo);

    let response: any;

    try {
      response = await this.requestFlutterwave('/payments', 'POST', {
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
      });
    } catch (error) {
      this.logger.error(
        `Flutterwave checkout creation failed: ${this.errorMessage(error)}`,
      );

      if (error instanceof FlutterwaveApiError) {
        if (error.statusCode === 400 || error.statusCode === 422) {
          throw new BadRequestException(
            'Flutterwave rejected the checkout request',
          );
        }
      }

      throw new ServiceUnavailableException(
        'Flutterwave checkout is temporarily unavailable. The payment attempt remains unresolved.',
      );
    }

    const checkoutUrl = response?.data?.link;

    if (
      response?.status !== 'success' ||
      typeof checkoutUrl !== 'string' ||
      !this.isValidCheckoutUrl(checkoutUrl)
    ) {
      this.logger.error(
        'Flutterwave did not return a valid hosted checkout URL',
      );

      throw new ServiceUnavailableException(
        'Flutterwave did not return a valid checkout session',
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
    if (!/^\d+$/.test(providerReference ?? '')) {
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
      return this.verificationError(
        error,
        'Flutterwave transaction verification failed',
      );
    }
  }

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
        outcome: 'unknown',
        reason: 'Payment reference is required',
      };
    }

    const normalizedReference = reference.trim();

    try {
      const response = await this.requestFlutterwave(
        `/transactions/verify_by_reference?tx_ref=${encodeURIComponent(normalizedReference)}`,
        'GET',
      );

      const transaction = response?.data;

      const providerReference =
        transaction?.id !== undefined &&
        transaction?.id !== null
          ? String(transaction.id)
          : '';

      if (!providerReference) {
        return {
          isSuccessful: false,
          retryable: true,
          outcome: 'unknown',
          reason:
            'Flutterwave reference verification returned no transaction ID',
        };
      }

      return this.parseVerifiedTransaction(
        response,
        providerReference,
        normalizedReference,
      );
    } catch (error) {
      return this.verificationError(
        error,
        'Flutterwave reference verification failed',
      );
    }
  }

  verifyWebhookSignature(
    _payload: any,
    signature: string,
  ): boolean {
    if (!this.webhookHash) {
      throw new ServiceUnavailableException(
        'Flutterwave webhook verification is not configured',
      );
    }

    if (
      typeof signature !== 'string' ||
      !signature.trim()
    ) {
      return false;
    }

    const received = Buffer.from(signature.trim(), 'utf8');
    const expected = Buffer.from(this.webhookHash, 'utf8');

    if (received.length !== expected.length) {
      return false;
    }

    return timingSafeEqual(received, expected);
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
          response?.message ??
          'Flutterwave verification was unsuccessful',
      };
    }

    const transaction = response.data;

    const transactionStatus = String(
      transaction.status ?? '',
    )
      .trim()
      .toLowerCase();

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
        [
          'failed',
          'cancelled',
          'canceled',
          'reversed',
        ].includes(transactionStatus)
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
      transaction.id !== undefined &&
      transaction.id !== null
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

    const reference =
      typeof transaction.tx_ref === 'string'
        ? transaction.tx_ref.trim()
        : '';

    if (!reference) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Flutterwave payment reference is missing',
      };
    }

    if (
      expectedReference &&
      reference !== expectedReference
    ) {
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

    const amountKobo = this.parseNairaToKobo(
      transaction.amount,
    );

    if (amountKobo === null || amountKobo < 1) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason:
          'Flutterwave transaction amount is invalid or has more than two decimal places',
      };
    }

    const method = this.parsePaymentMethod(
      transaction.payment_type,
    );

    if (!method) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason:
          'Flutterwave payment method is not supported by Chowlin',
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
      .trim()
      .toLowerCase()
      .replace(/[\s-]/g, '_');

    switch (method) {
      case 'card':
        return 'card';

      case 'bank_transfer':
      case 'banktransfer':
      case 'account':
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

  private parseNairaToKobo(value: unknown): number | null {
    if (
      typeof value !== 'string' &&
      typeof value !== 'number'
    ) {
      return null;
    }

    const amount = String(value).trim();

    if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) {
      return null;
    }

    const [nairaPart, koboPart = ''] = amount.split('.');
    const koboString = `${nairaPart}${koboPart.padEnd(2, '0')}`;

    try {
      const result = BigInt(koboString);

      if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
        return null;
      }

      return Number(result);
    } catch {
      return null;
    }
  }

  private koboToNaira(amountKobo: number): string {
    const naira = Math.floor(amountKobo / 100);
    const kobo = String(amountKobo % 100).padStart(2, '0');

    return `${naira}.${kobo}`;
  }

  private isValidCheckoutUrl(value: string): boolean {
    try {
      const url = new URL(value);

      return (
        url.protocol === 'https:' &&
        url.hostname === this.checkoutHost &&
        (url.port === '' || url.port === '443') &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  }

  private verificationError(
    error: unknown,
    logMessage: string,
  ): VerifiedPayment {
    const message = this.errorMessage(error);

    this.logger.error(
      `${logMessage}: ${message}`,
    );

    if (
      error instanceof FlutterwaveApiError &&
      [400, 404].includes(error.statusCode) &&
      /no transaction/i.test(error.message)
    ) {
      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'pending',
        reason: 'No Flutterwave transaction yet',
      };
    }

    if (error instanceof FlutterwaveApiError) {
      return {
        isSuccessful: false,
        retryable: error.retryable,
        outcome: 'unknown',
        reason: error.retryable
          ? 'Flutterwave verification is temporarily unavailable'
          : 'Flutterwave rejected the verification request; manual investigation may be required',
      };
    }

    if (error instanceof ServiceUnavailableException) {
      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'unknown',
        reason: 'Flutterwave configuration or service is unavailable',
      };
    }

    return {
      isSuccessful: false,
      retryable: true,
      outcome: 'unknown',
      reason: 'Unable to verify Flutterwave payment due to a network or unexpected error',
    };
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error
      ? error.message
      : String(error);
  }

  private async requestFlutterwave(
    path: string,
    method: 'GET' | 'POST',
    body?: Record<string, unknown>,
  ): Promise<any> {
    if (!this.secretKey) {
      throw new ServiceUnavailableException(
        'Flutterwave secret key is not configured',
      );
    }

    const controller = new AbortController();

    const timeout = setTimeout(() => {
      controller.abort();
    }, 30000);

    try {
      let response: Response;

      try {
        response = await fetch(`${this.baseUrl}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
          signal: controller.signal,
        });
      } catch (error) {
        const code =
          typeof error === 'object' &&
          error !== null &&
          'cause' in error &&
          typeof error.cause === 'object' &&
          error.cause !== null &&
          'code' in error.cause
            ? String(error.cause.code)
            : '';

        const retryableCodes = [
          'ECONNRESET',
          'ECONNREFUSED',
          'ENOTFOUND',
          'EAI_AGAIN',
          'ETIMEDOUT',
          'UND_ERR_CONNECT_TIMEOUT',
          'UND_ERR_HEADERS_TIMEOUT',
        ];

        if (
          controller.signal.aborted ||
          retryableCodes.includes(code)
        ) {
          throw new FlutterwaveApiError(
            'Flutterwave request timed out or the network is unavailable',
            0,
            true,
          );
        }

        throw new FlutterwaveApiError(
          'Could not connect to Flutterwave',
          0,
          true,
        );
      }

      const responseText = await response.text();

      let data: any;

      try {
        data = responseText
          ? JSON.parse(responseText)
          : {};
      } catch {
        throw new FlutterwaveApiError(
          'Flutterwave returned an invalid response',
          response.status,
          response.status >= 500,
        );
      }

      if (!response.ok) {
        const message =
          data?.message ??
          data?.error ??
          `Flutterwave request failed with HTTP ${response.status}`;

        const retryable =
          response.status === 408 ||
          response.status === 425 ||
          response.status === 429 ||
          response.status >= 500;

        this.logger.error(
          `Flutterwave API error (${response.status}): ${message}`,
        );

        throw new FlutterwaveApiError(
          message,
          response.status,
          retryable,
        );
      }

      return data;
    } finally {
      clearTimeout(timeout);
    }
  }
}
