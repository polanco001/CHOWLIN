import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CartItemDto {
  @IsUUID()
  menuItemId!: string;

  @IsInt()
  @Min(1)
  @Max(20)
  quantity!: number;
}

export class CheckoutDto {
  @IsUUID()
  vendorId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CartItemDto)
  items!: CartItemDto[];

  @IsString()
  @MinLength(5)
  @MaxLength(300)
  deliveryAddress!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  deliveryNote?: string;
}