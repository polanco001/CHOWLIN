import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CreatePaymentInput } from './payment-provider.interface';
import { FlutterwaveProvider } from './flutterwave.provider';

function makeConfig(values: Record<string, string | undefined>) {
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

const paymentInput: CreatePaymentInput = {
  reference: 'CHOW-TEST-1',
  amountKobo: 100_00,
  email: 'customer@example.com',
  redirectUrl: 'https://example.com/return',
  method: 'hosted_checkout',
};

describe('FlutterwaveProvider', () => {
  it('fails checkout creation with 503 when the secret key is missing', async () => {
    const provider = new FlutterwaveProvider(makeConfig({}));

    await expect(provider.createPayment(paymentInput)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('rejects unsupported checkout methods', async () => {
    const provider = new FlutterwaveProvider(
      makeConfig({ FLW_SECRET_KEY: 'flw-secret', FLW_WEBHOOK_HASH: 'hash' }),
    );

    await expect(
      provider.createPayment({
        ...paymentInput,
        method: 'card',
      } as unknown as CreatePaymentInput),
    ).rejects.toThrow(BadRequestException);
  });

  it('fails webhook verification with 503 when the webhook hash is missing', () => {
    const provider = new FlutterwaveProvider(makeConfig({}));

    expect(() => provider.verifyWebhookSignature({}, 'any-signature')).toThrow(
      ServiceUnavailableException,
    );
  });

  it('accepts the configured verif-hash and rejects mismatches', () => {
    const provider = new FlutterwaveProvider(
      makeConfig({ FLW_WEBHOOK_HASH: 'configured-hash' }),
    );

    expect(provider.verifyWebhookSignature({}, 'configured-hash')).toBe(true);
    expect(provider.verifyWebhookSignature({}, '  configured-hash  ')).toBe(
      true,
    );
    expect(provider.verifyWebhookSignature({}, 'wrong-hash')).toBe(false);
    expect(provider.verifyWebhookSignature({}, 'short')).toBe(false);
    expect(provider.verifyWebhookSignature({}, '')).toBe(false);
    expect(
      provider.verifyWebhookSignature({}, undefined as unknown as string),
    ).toBe(false);
  });
});
