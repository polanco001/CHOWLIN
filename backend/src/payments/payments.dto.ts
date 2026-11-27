
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Min,
} from 'class-validator';

export enum PaymentProvider {
  FLUTTERWAVE = 'flutterwave',
}

export enum PaymentMethod {
  CARD = 'card',
  BANK_TRANSFER = 'bank_transfer',
}

export class InitializePaymentDto {
  @IsEnum(PaymentProvider)
  provider!: PaymentProvider;

  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @IsInt()
  @Min(100)
  amountKobo!: number;

  @IsOptional()
  @IsUUID('4')
  orderId?: string;

  @IsUUID('4')
  idempotencyKey!: string;
}
