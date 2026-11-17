import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const NIGERIAN_PHONE = /^(\+?234|0)[789][01]\d{8}$/;

export class CartItemDto {
  @IsUUID('4')
  menuItemId!: string;

  @IsInt()
  @Min(1)
  @Max(20)
  quantity!: number;
}

export class CheckoutDto {
  @IsUUID('4')
  vendorId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CartItemDto)
  items!: CartItemDto[];

  @IsUUID('4')
  dropOffPointId!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(300)
  deliveryAddress!: string;

  @IsString()
  @Matches(NIGERIAN_PHONE, { message: 'Enter a valid Nigerian phone number' })
  phone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  deliveryNote?: string;
}