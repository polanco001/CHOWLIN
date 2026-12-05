
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Min,
} from 'class-validator';

export enum PaymentProvider {
  FLUTTERWAVE = 'flutterwave',
  BACHS = 'bash',
}

export enum PaymentMethod {
  HOSTED_CHECKOUT = 'hosted_checkout',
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
