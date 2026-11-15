import { IsString, Matches } from 'class-validator';

// Customer delivery code. Format: CHW-XXXX-YY (spec 14.5).
export class DeliveryCodeDto {
  @IsString()
  @Matches(/^CHW-[A-Z0-9]{4}-[A-Z]{2}$/i, {
    message: 'Delivery code must look like CHW-XXXX-YY',
  })
  code!: string;
}