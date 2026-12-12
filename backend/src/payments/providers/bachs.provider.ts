import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bachs, webhooks } from '@bachs/sdk';
import type {
  CheckoutSessionResponse,
  PaymentMethodCorridor,
  WebhookEvent,
} from '@bachs/sdk';
import {
  CreatePaymentInput,
  PaymentSession,
  PaymentMethod,
  VerifiedPayment,
} from './payment-provider.interface';

type BachsHeaders = Record<
  string,
  string | string[] | undefined
>;

export class BachsCheckoutCreationException extends ServiceUnavailableException {
  readonly outcomeUnknown: boolean;

  constructor(message: string, outcomeUnknown: boolean) {
    super(message);
    this.name = 'BachsCheckoutCreationException';
    this.outcomeUnknown = outcomeUnknown;
  }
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

  private readonly terminalCheckoutStatuses = new Set([
    'expired',
    'cancelled',
    'canceled',
    'failed',
  ]);

  private readonly successfulPaymentStatuses = new Set([
    'paid',
    'succeeded',
    'successful',
    'completed',
  ]);

  private readonly pendingPaymentStatuses = new Set([
    'pending',
    'processing',
    'created',
    'open',
    'unpaid',
    'requires_payment_method',
    'requires_confirmation',
    'requires_action',
    'accepted',
  ]);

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

    const amount = BigInt(amountKobo);
    const naira = amount / 100n;
    const kobo = amount % 100n;

    return `${naira.toString()}.${kobo
      .toString()
      .padStart(2, '0')}`;
  }

  private parseNairaToKobo(
    amount: unknown,
  ): number | null {
    if (
      typeof amount !== 'string' ||
      !/^\d+(\.\d{1,2})?$/.test(amount)
    ) {
      return null;
    }

    try {
      const [nairaPart, koboPart = ''] = amount.split('.');

      const naira = BigInt(nairaPart);
      const kobo = BigInt(koboPart.padEnd(2, '0'));

      const result = naira * 100n + kobo;

      if (
        result < 100n ||
        result > BigInt(Number.MAX_SAFE_INTEGER)
      ) {
        return null;
      }

      return Number(result);
    } catch {
      return null;
    }
  }

  private normalizeStatus(
    value: unknown,
  ): string | null {
    if (typeof value !== 'string') {
      return null;
    }

    const normalized = value.trim().toLowerCase();

    return normalized || null;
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

  private validateReturnUrl(
    value: string,
    settingName: string,
  ): string {
    let url: URL;

    try {
      url = new URL(value);
    } catch {
      throw new ServiceUnavailableException(
        `${settingName} is not a valid URL`,
      );
    }

    const allowedHosts = new Set([
      'chowlin.shop',
      'www.chowlin.shop',
    ]);

    if (
      url.protocol !== 'https:' ||
      !allowedHosts.has(url.hostname.toLowerCase()) ||
      (url.port !== '' && url.port !== '443') ||
      url.username ||
      url.password
    ) {
      throw new ServiceUnavailableException(
        `${settingName} must use an approved Chowlin HTTPS URL`,
      );
    }

    return url.toString();
  }

  private validateCheckoutUrl(value: string): string {
    let url: URL;

    try {
      url = new URL(value);
    } catch {
      throw new ServiceUnavailableException(
        'Bachs returned an invalid checkout URL',
      );
    }

    // Bachs uses separate exact hostnames for hosted checkout.
    // Do not replace this with a broad *.bachs.io check.
    const allowedHosts = new Set([
      'checkout.bachs.io',
      'sandbox-checkout.bachs.io',
    ]);

    const hostname = url.hostname.toLowerCase();

    if (
      url.protocol !== 'https:' ||
      !allowedHosts.has(hostname) ||
      (url.port !== '' && url.port !== '443') ||
      url.username ||
      url.password
    ) {
      this.logger.error(
        `Bachs returned an unexpected checkout hostname: ${hostname}`,
      );

      throw new ServiceUnavailableException(
        'Bachs returned an unsafe checkout URL',
      );
    }

    return url.toString();
  }

  private getProviderErrorStatus(
    error: unknown,
  ): number | null {
    if (!error || typeof error !== 'object') {
      return null;
    }

    const value = error as {
      status?: unknown;
      statusCode?: unknown;
      response?: {
        status?: unknown;
      };
    };

    const candidates = [
      value.status,
      value.statusCode,
      value.response?.status,
    ];

    for (const candidate of candidates) {
      if (
        typeof candidate === 'number' &&
        Number.isInteger(candidate)
      ) {
        return candidate;
      }
    }

    return null;
  }

  private isRetryableProviderError(
    error: unknown,
  ): boolean {
    const status = this.getProviderErrorStatus(error);

    if (status !== null) {
      return (
        status === 408 ||
        status === 425 ||
        status === 429 ||
        status >= 500
      );
    }

    if (error instanceof Error) {
      const possibleCode = (
        error as Error & { code?: string }
      ).code;

      const networkCodes = new Set([
        'ECONNRESET',
        'ECONNREFUSED',
        'ETIMEDOUT',
        'EAI_AGAIN',
        'ENETUNREACH',
        'EHOSTUNREACH',
        'UND_ERR_CONNECT_TIMEOUT',
        'UND_ERR_HEADERS_TIMEOUT',
        'UND_ERR_SOCKET',
      ]);

      if (possibleCode && networkCodes.has(possibleCode)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Bachs SDK errors may expose outcomeUnknown directly or
   * through a nested cause. Only an explicit boolean is trusted.
   */
  private getOutcomeUnknown(
    error: unknown,
  ): boolean | null {
    let current: unknown = error;

    for (let depth = 0; depth < 5; depth += 1) {
      if (!current || typeof current !== 'object') {
        return null;
      }

      const value = current as {
        outcomeUnknown?: unknown;
        cause?: unknown;
      };

      if (typeof value.outcomeUnknown === 'boolean') {
        return value.outcomeUnknown;
      }

      current = value.cause;
    }

    return null;
  }

  async createPayment(
    input: CreatePaymentInput,
  ): Promise<PaymentSession> {
    if (input.method !== 'hosted_checkout') {
      throw new BachsCheckoutCreationException(
        'Bachs supports hosted checkout only',
        false,
      );
    }

    if (
      typeof input.reference !== 'string' ||
      !input.reference.trim()
    ) {
      throw new BachsCheckoutCreationException(
        'A valid Chowlin payment reference is required',
        false,
      );
    }

    if (
      input.idempotencyKey !== undefined &&
      (
        typeof input.idempotencyKey !== 'string' ||
        !input.idempotencyKey.trim()
      )
    ) {
      throw new BachsCheckoutCreationException(
        'Invalid payment idempotency key',
        false,
      );
    }

    let successUrl: string;
    let cancelUrl: string;
    let amount: string;
    let client: Bachs;

    // These operations happen before the checkout request is sent.
    try {
      successUrl = this.validateReturnUrl(
        this.config.get<string>('BACHS_SUCCESS_URL') ??
          'https://chowlin.shop/payment-callback',
        'BACHS_SUCCESS_URL',
      );

      cancelUrl = this.validateReturnUrl(
        this.config.get<string>('BACHS_CANCEL_URL') ??
          'https://chowlin.shop/payment-cancelled',
        'BACHS_CANCEL_URL',
      );

      amount = this.amountToNaira(input.amountKobo);
      client = this.getClient();
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw new BachsCheckoutCreationException(
          error.message,
          false,
        );
      }

      throw new BachsCheckoutCreationException(
        'Bachs checkout configuration or payment details are invalid',
        false,
      );
    }

    let response;

    try {
      response = await client.checkoutSessions.create(
        {
          pricing: {
            currency: 'NGN',
            amount,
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
      // A clear HTTP rejection (bad request, bad key, forbidden,
      // not found, invalid data) means Bachs did not create a
      // checkout. Anything else stays "unknown" unless the SDK
      // explicitly says otherwise.
      const status = this.getProviderErrorStatus(error);

      const definitelyRejected =
        status !== null &&
        [400, 401, 403, 404, 422].includes(status);

      const outcomeUnknown =
        this.getOutcomeUnknown(error) ?? !definitelyRejected;

      this.logger.error(
        `Bachs checkout creation failed. HTTP status: ${status ?? 'none'}. Outcome unknown: ${outcomeUnknown}. Message: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      throw new BachsCheckoutCreationException(
        outcomeUnknown
          ? 'Bachs checkout creation has an uncertain outcome. The attempt requires reconciliation.'
          : 'Bachs confirmed that checkout creation did not complete.',
        outcomeUnknown,
      );
    }

    // A successful but incomplete response is also treated as
    // uncertain: Bachs may already have created the checkout.
    if (
      typeof response.checkout_id !== 'string' ||
      !response.checkout_id.trim() ||
      typeof response.checkout_url !== 'string' ||
      !response.checkout_url.trim()
    ) {
      this.logger.error(
        'Bachs returned an incomplete checkout session',
      );

      throw new BachsCheckoutCreationException(
        'Bachs returned an incomplete checkout session. Its outcome requires reconciliation.',
        true,
      );
    }

    let checkoutUrl: string;

    try {
      checkoutUrl = this.validateCheckoutUrl(
        response.checkout_url,
      );
    } catch {
      throw new BachsCheckoutCreationException(
        'Bachs created a checkout but returned an unsafe checkout URL. Manual reconciliation is required.',
        true,
      );
    }

    return {
      method: 'hosted_checkout',
      checkoutUrl,
      providerReference: response.checkout_id,
      checkoutExpiresAt: this.parseCheckoutExpiry(
        response.expires_at,
      ),
    };
  }

  async verifyPayment(
    checkoutId: string,
  ): Promise<VerifiedPayment> {
    if (
      typeof checkoutId !== 'string' ||
      !checkoutId.trim() ||
      checkoutId.length > 256
    ) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Invalid Bachs checkout ID',
      };
    }

    let checkout: CheckoutSessionResponse;

    try {
      checkout = await this.getClient()
        .checkoutSessions.get(checkoutId);
    } catch (error) {
      const retryable =
        this.isRetryableProviderError(error);

      this.logger.warn(
        `Bachs checkout verification failed. Retryable: ${retryable}`,
      );

      return {
        isSuccessful: false,
        retryable,
        outcome: 'unknown',
        reason: retryable
          ? 'Bachs verification is temporarily unavailable'
          : 'Bachs could not establish the checkout state. Manual investigation may be required.',
      };
    }

    if (
      !checkout ||
      checkout.checkout_id !== checkoutId
    ) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Bachs checkout identity does not match the requested checkout',
      };
    }

    const checkoutStatus = this.normalizeStatus(
      checkout.status,
    );

    const paymentStatus = this.normalizeStatus(
      checkout.payment_status,
    );

    const chargeStatus = this.normalizeStatus(
      checkout.charge?.status,
    );

    const paymentStatuses = [
      paymentStatus,
      chargeStatus,
    ].filter(
      (value): value is string => value !== null,
    );

    const hasSuccessfulPaymentStatus =
      paymentStatuses.some((value) =>
        this.successfulPaymentStatuses.has(value),
      );

    const hasPendingPaymentStatus =
      paymentStatuses.some((value) =>
        this.pendingPaymentStatuses.has(value),
      );

    const hasTerminalPaymentStatus =
      paymentStatuses.some((value) =>
        this.terminalCheckoutStatuses.has(value),
      );

    if (
      checkoutStatus &&
      this.terminalCheckoutStatuses.has(checkoutStatus)
    ) {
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

      const amountKobo = this.parseNairaToKobo(
        checkout.amount,
      );

      const currency = checkout.currency;
      const reference = checkout.reference;

      if (
        amountKobo === null ||
        currency !== 'NGN' ||
        typeof reference !== 'string' ||
        !reference.trim()
      ) {
        return {
          isSuccessful: false,
          retryable: false,
          outcome: 'unknown',
          reason: 'Bachs confirmed a terminal checkout but returned incomplete checkout identity or pricing details',
        };
      }

      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'terminal',
        reason: 'Bachs confirmed that this checkout can no longer complete',
        checkoutId: checkout.checkout_id,
        reference,
        amountKobo,
        currency,
      };
    }

    if (hasTerminalPaymentStatus) {
      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'unknown',
        reason: 'Bachs returned a failed payment status without a confirmed terminal checkout',
      };
    }

    const paymentIsSuccessful =
      paymentStatus !== null &&
      this.successfulPaymentStatuses.has(paymentStatus);

    const chargeIsSuccessful =
      chargeStatus !== null &&
      this.successfulPaymentStatuses.has(chargeStatus);

    if (
      checkoutStatus !== 'completed' ||
      !paymentIsSuccessful ||
      !chargeIsSuccessful
    ) {
      if (hasPendingPaymentStatus) {
        return {
          isSuccessful: false,
          retryable: true,
          outcome: 'pending',
          reason: 'Bachs payment is still pending',
        };
      }

      return {
        isSuccessful: false,
        retryable: true,
        outcome: 'unknown',
        reason: 'Bachs has not supplied sufficient evidence of successful collection',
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
      currency !== 'NGN' ||
      !paymentMethod ||
      typeof paymentId !== 'string' ||
      !paymentId.trim()
    ) {
      return {
        isSuccessful: false,
        retryable: false,
        outcome: 'unknown',
        reason: 'Bachs confirmed a successful payment but returned incomplete or unsupported payment details',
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
        reason: 'Bachs payment is missing the Chowlin payment reference',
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
    headers: BachsHeaders,
  ): WebhookEvent {
    if (!rawBody || rawBody.length === 0) {
      throw new Error('Missing Bachs webhook request body');
    }

    return webhooks.constructEvent(
      rawBody,
      headers,
      this.getWebhookSecret(),
    );
  }

  verifyWebhookSignature(
    _payload: unknown,
    _signature: string,
    rawBody?: string | Uint8Array,
    headers?: BachsHeaders,
  ): boolean {
    if (
      rawBody === undefined ||
      rawBody === null ||
      rawBody.length === 0 ||
      !headers
    ) {
      return false;
    }

    try {
      this.constructWebhookEvent(rawBody, headers);
      return true;
    } catch (error) {
      if (
        error instanceof ServiceUnavailableException
      ) {
        throw error;
      }

      return false;
    }
  }
}