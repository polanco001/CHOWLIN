export interface CreatePaymentInput {
  reference: string;
  amountKobo: number;
  email: string;
  redirectUrl: string;
}

export interface PaymentSession {
  checkoutUrl: string;
  providerReference?: string;
}

export interface VerifiedPayment {
  isSuccessful: boolean;
  amountKobo: number;
  currency: string;
  reference: string;
  providerReference: string;
}

export interface IPaymentProvider {
  createPayment(input: CreatePaymentInput): Promise<PaymentSession>;
  verifyPayment(providerReference: string): Promise<VerifiedPayment>;
  verifyWebhookSignature(payload: any, signature: string): boolean;
}