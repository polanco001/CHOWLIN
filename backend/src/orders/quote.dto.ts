import { IsUUID } from 'class-validator';

export class QuoteQueryDto {
  @IsUUID()
  vendorId!: string;

  @IsUUID()
  dropOffPointId!: string;
}