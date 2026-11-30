
export type PaymentMethod = 'card' | 'bank_transfer';

export interface CreatePaymentInput {
  reference: string;
  amountKobo: number;
  email: string;
  redirectUrl: string;
  method: PaymentMethod;
}

export interface CardPaymentSession {
  method: 'card';
  checkoutUrl: string;
}

export interface BankTransferPaymentSession {
  method: 'bank_transfer';
  accountNumber: string;
  bankName: string;
  accountName?: string;
  note?: string;
  orderRef: string;
  flwReference: string;
  expiresAt: string;
}

export type PaymentSession =
  | CardPaymentSession
  | BankTransferPaymentSession;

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
