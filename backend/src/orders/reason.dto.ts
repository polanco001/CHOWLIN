import { IsString, MaxLength, MinLength } from 'class-validator';

export class ReasonDto {
  @IsString()
  @MinLength(3, { message: 'Please give a reason' })
  @MaxLength(200)
  reason!: string;
}