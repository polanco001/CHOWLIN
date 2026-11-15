import { IsString, Matches } from 'class-validator';

// Vendor → rider handoff. Format: CHW-XXXX (spec 14.4).
export class PickupCodeDto {
  @IsString()
  @Matches(/^CHW-[A-Z0-9]{4}$/i, {
    message: 'Pickup code must look like CHW-XXXX',
  })
  code!: string;
}