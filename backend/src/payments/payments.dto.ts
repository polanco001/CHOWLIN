import { IsEnum, IsInt, IsOptional, IsUUID, Min } from 'class-validator';

export enum PaymentProvider {
  FLUTTERWAVE = 'flutterwave',
}

export class InitializePaymentDto {
  @IsEnum(PaymentProvider)
  provider!: PaymentProvider;

  @IsInt()
  @Min(100)
  amountKobo!: number;

  @IsOptional()
  @IsUUID('4')
  orderId?: string;
}