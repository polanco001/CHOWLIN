import { IsEnum, IsInt, IsOptional, IsUUID, Min } from 'class-validator';

export enum PaymentProvider {
  FLUTTERWAVE = 'flutterwave',
  KORA = 'kora',
  BACHS = 'bachs',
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