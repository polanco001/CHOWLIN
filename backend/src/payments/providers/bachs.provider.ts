
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bachs, webhooks } from '@bachs/sdk';
import type { PaymentMethodCorridor } from '@bachs/sdk';
import {
  CreatePaymentInput,
  PaymentSession,
  PaymentMethod,
  VerifiedPayment,
} from './payment-provider.interface';

interface BachsCheckoutDetails {
  checkout_id: string;
  status: string;
  payment_status?: string | null;
  amount?: string;
  currency?: string;
  reference?: string | null;
  payment_method?: string | null;
  expires_at?: string | null;
  charge?: {
    payment_id?: string | null;
    status?: string;
    amount?: string;
    currency?: string;
    payment_method?: string | null;
  } | null;
}

export interface BachsWebhookEvent {
  id: string;
  type: string;
  created_at: string;
  organization_id: string;
  data: Record<string, unknown>;
}

@Injectable()
export class BachsProvider {
  private readonly logger = new Logger(BachsProvider.name);

  private client?: Bachs;
  private cachedApiKey?: string;

  private readonly paymentMethods: PaymentMethodCorridor[] = [
    'NGN_CARD',
    'NGN_BANK_TRANSFER',
  ];

  private readonly terminalCheckoutStatuses = [
    'expired',
    'cancelled',
    'canceled',
    'failed',
  ];

  private readonly successfulPaymentStatuses = [
    'succeeded',
    'successful',
    'completed',
  ];

  private readonly pendingPaymentStatuses = [
    'pending',
    'processing',
    'created',
    'open',
    'unpaid',
    'requires_payment_method',
    'requires_confirmation',
  ];

  constructor(
    private readonly config: ConfigService,
  ) {}

  private getClient(): Bachs {
    const apiKey = this.config.get<string>('BACHS_API_KEY');

    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Bachs payment provider is not configured',
      );
    }

    if (
      !apiKey.startsWith('sk_sandbox_') &&
      !apiKey.startsWith('sk_live_')
    ) {
      throw new ServiceUnavailableException(
        'Bachs API key has an invalid environment prefix',
      );
    }

    if (!this.client || this.cachedApiKey !== apiKey) {
      this.client = new Bachs({ apiKey });
      this.cachedApiKey = apiKey;
    }

    return this.client;
  }

  private getWebhookSecret(): string {
    const secret = this.config.get<string>(
      'BACHS_WEBHOOK_SECRET',
    );

    if (!secret) {
      throw new ServiceUnavailableException(
        'Bachs webhook verification is not configured',
      );
    }

    return secret;
  }

  private amountToNaira(amountKobo: number): string {
    if (
      !Number.isSafeInteger(amountKobo) ||
      amountKobo < 100
    ) {
      throw new Error('Invalid payment amount');
    }

    const naira = Math.floor(amountKobo / 100);
    const kobo = amountKobo % 100;

    return `${naira}.${String(kobo).padStart(2, '0')}`;
  }

  private parseNairaToKobo(amount: unknown): number | null {
    if (
      typeof amount !== 'string' ||
      !/^\d+(\.\d{1,2})?$/.test(amount)
    ) {
      return null;
    }

    const [nairaPart, koboPart = ''] = amount.split('.');

    const naira = Number(nairaPart);
    const kobo = Number(koboPart.padEnd(2, '0'));

    if (!Number.isSafeInteger(naira)) {
      return null;
    }

    const result = naira * 100 + kobo;

    return Number.isSafeInteger(result)
      ? result
      : null;
  }

  private parseCheckoutExpiry(
    expiresAt: unknown,
  ): string | undefined {
    if (
      typeof expiresAt !== 'string' ||
      !expiresAt.trim()
    ) {
      return undefined;
    }

    const timestamp = Date.parse(expiresAt);

    if (!Number.isFinite(timestamp)) {
      this.logger.warn(
        'Bachs returned an invalid checkout expiry timestamp',
      );

      return undefined;
    }

    return new Date(timestamp).toISOString();
  }

  private mapPaymentMethod(
    paymentMethod: unknown,
  ): PaymentMethod | null {
    if (typeof paymentMethod !== 'string') {
      return null;
    }

    const normalized = paymentMethod
      .trim()
      .toUpperCase();

    if (
      normalized === 'CARD' ||
      normalized === 'NGN_CARD'
    ) {
      return 'card';
    }

    if (
      normalized === 'BANK_TRANSFER' ||
      normalized === 'NGN_BANK_TRANSFER'
    ) {
      return 'bank_transfer';
    }

    return null;
  }

  async createPayment(
    input: CreatePaymentInput,
  ): Promise<PaymentSession> {
    if (input.method !== 'hosted_checkout') {
      throw new Error(
        'Bachs supports hosted checkout only',
      );
    }

    const successUrl =
      this.config.get<string>('BACHS_SUCCESS_URL') ??
      'https://chowlin.shop/payment-callback';

    const cancelUrl =
      this.config.get<string>('BACHS_CANCEL_URL') ??
      'https://chowlin.shop/payment-cancelled';

    if (
      !successUrl.startsWith('https://') ||
      !cancelUrl.startsWith('https://')
    ) {
      throw new Error(
        'Bachs checkout return URLs must use HTTPS',
      );
    }

    let response;

    try {
      response = await this.getClient().checkoutSessions.create(
        {
          pricing: {
            currency: 'NGN',
            amount: this.amountToNaira(input.amountKobo),
          },
          reference: input.reference,
          success_url: successUrl,
          cancel_url: cancelUrl,
          payment_method_types: this.paymentMethods,
          expires_in_minutes: 60,
        },
        input.idempotencyKey
          ? { idempotencyKey: input.idempotencyKey }
          : undefined,
      );
    } catch (error) {
      this.logger.error(
        `Bachs checkout creation failed: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );

      throw new ServiceUnavailableException(
        'Bachs could not create the checkout session. Please try again later.',
      );
    }

    if (
      typeof response.checkout_id !== 'string' ||
      !response.checkout_id ||
      typeof response.checkout_url !== 'string' ||
      !response.checkout_url
    ) {
      this.logger.error(
        'Bachs returned an incomplete checkout session',
      );

      throw new ServiceUnavailableException(
        'Bachs returned an incomplete checkout session',
      );
    }

    let checkoutUrl: URL;

    try {
      checkoutUrl = new URL(response.checkout_url);
    } catch {
      throw new ServiceUnavailableException(
        'Bachs returned an invalid checkout URL',
      );
    }

    if (
      checkoutUrl.protocol !== 'https:' ||
      checkoutUrl.hostname !== 'checkout.bachs.io' ||
      checkoutUrl.username ||
      checkoutUrl.password
    ) {
      this.logger.error(
        'Bachs returned a checkout URL with an unexpected host',
      );

      throw new ServiceUnavailableException(
        'Bachs returned an unsafe checkout URL',
      );
    }

    const checkoutExpiresAt = this.parseCheckoutExpiry(
      response.expires_at,
    );

    return {
      method: 'hosted_checkout',
      checkoutUrl: checkoutUrl.toString(),
      providerReference: response.checkout_id,
      checkoutExpiresAt,
    };
  }

  async verifyPayment(
    checkoutId: string,
  ): Promise<VerifiedPayment> {
    if (
      typeof checkoutId !== 'string' ||
      !checkoutId.trim()
    ) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Invalid Bachs checkout ID',
      };
    }

    let checkout: BachsCheckoutDetails;

    try {
      checkout = await this.getClient()
        .checkoutSessions.get(checkoutId) as BachsCheckoutDetails;
    } catch (error) {
      this.logger.warn(
        `Bachs checkout verification could not complete: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );

      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'unknown',
        reason: 'Bachs checkout verification is temporarily unavailable',
      };
    }

    if (checkout.checkout_id !== checkoutId) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Bachs checkout ID does not match',
      };
    }

    const status = checkout.status?.toLowerCase();
    const paymentStatus = checkout.payment_status?.toLowerCase();
    const chargeStatus = checkout.charge?.status?.toLowerCase();

    const observedStatuses = [
      paymentStatus,
      chargeStatus,
    ].filter(
      (value): value is string =>
        typeof value === 'string' && value.length > 0,
    );

    const hasSuccessfulPaymentStatus = observedStatuses.some(
      (value) =>
        this.successfulPaymentStatuses.includes(value),
    );

    const hasPendingPaymentStatus = observedStatuses.some(
      (value) =>
        this.pendingPaymentStatuses.includes(value),
    );

    const isTerminalCheckout =
      typeof status === 'string' &&
      this.terminalCheckoutStatuses.includes(status);

    // A terminal checkout cannot be treated as failed when
    // payment records contradict it or still show processing.
    if (isTerminalCheckout) {
      if (
        hasSuccessfulPaymentStatus ||
        hasPendingPaymentStatus
      ) {
        return {
          isSuccessful: false,
          retryable: true,
          outcome: 'unknown',
          reason: 'Bachs returned conflicting checkout and payment statuses',
        };
      }

      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'terminal',
        reason: 'Bachs confirmed that the checkout cannot complete successfully',
      };
    }

    // A failed charge alone does not prove that the entire
    // checkout session is terminal.
    if (
      observedStatuses.some((value) =>
        this.terminalCheckoutStatuses.includes(value),
      )
    ) {
      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'unknown',
        reason: 'Bachs payment status is terminal but the checkout status is not',
      };
    }

    if (
      status !== 'completed' ||
      paymentStatus !== 'succeeded' ||
      chargeStatus !== 'succeeded'
    ) {
      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'pending',
        reason: 'Bachs payment has not been fully confirmed yet',
      };
    }

    const amountKobo = this.parseNairaToKobo(
      checkout.charge?.amount,
    );

    const currency = checkout.charge?.currency;

    const paymentMethod = this.mapPaymentMethod(
      checkout.charge?.payment_method ??
      checkout.payment_method,
    );

    const paymentId = checkout.charge?.payment_id;

    if (
      amountKobo === null ||
      amountKobo < 100 ||
      currency !== 'NGN' ||
      !paymentMethod ||
      typeof paymentId !== 'string' ||
      !paymentId.trim()
    ) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Bachs returned incomplete or unsupported payment details',
      };
    }

    if (
      typeof checkout.reference !== 'string' ||
      !checkout.reference.trim()
    ) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Bachs checkout is missing the Chowlin payment reference',
      };
    }

    return {
      isSuccessful: true,
      amountKobo,
      currency,
      reference: checkout.reference,
      providerReference: paymentId,
      method: paymentMethod,
    };
  }

  constructWebhookEvent(
    rawBody: string | Uint8Array,
    headers: Record<
      string,
      string | string[] | undefined
    >,
  ): BachsWebhookEvent {
    const event = webhooks.constructEvent(
      rawBody,
      headers,
      this.getWebhookSecret(),
    );

    return event as BachsWebhookEvent;
  }

  verifyWebhookSignature(
    _payload: any,
    _signature: string,
    rawBody?: string | Uint8Array,
    headers?: Record<
      string,
      string | string[] | undefined
    >,
  ): boolean {
    if (!rawBody || !headers) {
      return false;
    }

    try {
      this.constructWebhookEvent(rawBody, headers);
      return true;
    } catch {
      return false;
    }
  }
}
