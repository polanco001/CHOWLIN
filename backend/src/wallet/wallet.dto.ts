import { IsInt, IsString, IsUUID, Matches, Max, Min } from 'class-validator';

const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;

export class TransferDto {
  @IsString()
  @Matches(USERNAME_PATTERN, {
    message:
      'Username must be 3–24 characters: lowercase letters, numbers, underscores',
  })
  username!: string;

  // Integer kobo only — no floats, ever.
  @IsInt({ message: 'amountKobo must be an integer' })
  @Min(100, { message: 'Minimum transfer is ₦1' })
  @Max(50_000_000, { message: 'Maximum single transfer is ₦500,000' })
  amountKobo!: number;

  // Client-generated UUID. Retries with the same key are idempotent.
  @IsUUID('4', { message: 'idempotencyKey must be a v4 UUID' })
  idempotencyKey!: string;
}