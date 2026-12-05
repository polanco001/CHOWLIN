
export type PaymentMethod =
  | 'card'
  | 'bank_transfer'
  | 'ussd'
  | 'internetbanking'
  | 'opay';

export type PaymentAttemptMethod =
  | PaymentMethod
  | 'hosted_checkout';

export type PaymentVerificationOutcome =
  | 'pending'
  | 'terminal'
  | 'unknown';

export interface CreatePaymentInput {
  reference: string;
  amountKobo: number;
  email: string;
  redirectUrl: string;
  method: 'hosted_checkout';
  idempotencyKey?: string;
}

export interface HostedCheckoutPaymentSession {
  method: 'hosted_checkout';
  checkoutUrl: string;
  providerReference?: string;
  checkoutExpiresAt?: string;
}

export type PaymentSession = HostedCheckoutPaymentSession;

export type VerifiedPayment =
  | {
      isSuccessful: true;
      amountKobo: number;
      currency: string;
      reference: string;
      providerReference: string;
      method: PaymentMethod;
    }
  | {
      isSuccessful: false;
      retryable: boolean;
      reason: string;

      /**
       * pending:
       * Provider confirms payment is not finished.
       *
       * terminal:
       * Provider confirms the checkout/payment can no longer succeed.
       *
       * unknown:
       * Provider response is unavailable, incomplete,
       * contradictory, or cannot safely establish its state.
       *
       * Optional temporarily for compatibility while
       * both payment providers are being updated.
       */
      outcome?: PaymentVerificationOutcome;
    };

export interface IPaymentProvider {
  createPayment(input: CreatePaymentInput): Promise<PaymentSession>;

  verifyPayment(
    providerReference: string,
  ): Promise<VerifiedPayment>;

  verifyWebhookSignature(
    payload: any,
    signature: string,
    rawBody?: string | Uint8Array,
    headers?: Record<string, string | string[] | undefined>,
  ): boolean;
}
