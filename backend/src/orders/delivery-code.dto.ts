import { IsString, Matches } from 'class-validator';

// Customer delivery code: a random 5-digit code, given by the customer to the rider.
// Send it as a string, for example "04821".
export class DeliveryCodeDto {
  @IsString()
  @Matches(/^\d{5}$/, {
    message: 'Delivery code must be 5 digits',
  })
  code!: string;
}