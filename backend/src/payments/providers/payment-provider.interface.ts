export type PaymentMethod =
  | 'card'
  | 'bank_transfer'
  | 'ussd'
  | 'internetbanking'
  | 'opay';

export type PaymentAttemptMethod =
  | PaymentMethod
  | 'hosted_checkout';

export interface CreatePaymentInput {
  reference: string;
  amountKobo: number;
  email: string;
  redirectUrl: string;
  method: 'hosted_checkout';
}

export interface HostedCheckoutPaymentSession {
  method: 'hosted_checkout';
  checkoutUrl: string;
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
    };

export interface IPaymentProvider {
  createPayment(input: CreatePaymentInput): Promise<PaymentSession>;
  verifyPayment(providerReference: string): Promise<VerifiedPayment>;
  verifyWebhookSignature(payload: any, signature: string): boolean;
}