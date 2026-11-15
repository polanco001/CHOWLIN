import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

const ALLOWED_REASONS = [
  'ordered_by_mistake',
  'wrong_address',
  'no_longer_needed',
  'other',
] as const;

export type CancellationReason = (typeof ALLOWED_REASONS)[number];

export class CancelOrderDto {
  @IsIn(ALLOWED_REASONS, { message: 'Invalid cancellation reason' })
  reason!: CancellationReason;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;
}