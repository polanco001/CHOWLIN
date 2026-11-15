import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

const NIGERIAN_PHONE = /^(\+?234|0)[789][01]\d{8}$/;

export class UpdateMeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  full_name?: string;

  @IsOptional()
  @IsString()
  @Matches(NIGERIAN_PHONE, { message: 'Enter a valid Nigerian phone number' })
  phone?: string;

  @IsOptional()
  @IsUUID('4')
  default_zone_id?: string;
}