import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { CheckoutDto } from './checkout.dto';

// Temporary flat fee: 50000 kobo = 500 naira. We replace this with
// campus delivery zones later.
const FLAT_DELIVERY_FEE_KOBO = 50000;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(private readonly supabase: SupabaseService) {}

  async checkout(customerId: string, dto: CheckoutDto) {
    const { data, error } = await this.supabase.admin.rpc('create_order', {
      p_customer_id: customerId,
      p_vendor_id: dto.vendorId,
      p_items: dto.items.map((i) => ({
        menu_item_id: i.menuItemId,
        quantity: i.quantity,
      })),
      p_delivery_address: dto.deliveryAddress,
      p_delivery_note: dto.deliveryNote ?? null,
      p_delivery_fee_kobo: FLAT_DELIVERY_FEE_KOBO,
    });

    if (error) {
      if (error.code === 'P0001') {
        throw new BadRequestException(error.message);
      }
      this.logger.error(`Checkout failed: ${error.code} ${error.message}`);
      throw new InternalServerErrorException('Could not create your order');
    }

    return data;
  }

  async payWithCredit(customerId: string, orderId: string) {
    const { data, error } = await this.supabase.admin.rpc(
      'pay_order_with_wallet',
      { p_order_id: orderId, p_customer_id: customerId },
    );

    if (error) {
      if (error.code === 'P0001') {
        throw new BadRequestException(error.message);
      }
      this.logger.error(`Wallet payment failed: ${error.code} ${error.message}`);
      throw new InternalServerErrorException('Could not complete payment');
    }

    return data;
  }

  async acceptOrder(vendorUserId: string, orderId: string) {
    const { data, error } = await this.supabase.admin.rpc('accept_order', {
      p_order_id: orderId,
      p_vendor_user_id: vendorUserId,
    });

    if (error) {
      if (error.code === 'P0001') {
        throw new BadRequestException(error.message);
      }
      this.logger.error(`Accept failed: ${error.code} ${error.message}`);
      throw new InternalServerErrorException('Could not accept the order');
    }

    return data;
  }

  async markPreparing(vendorUserId: string, orderId: string) {
    const { data, error } = await this.supabase.admin.rpc(
      'mark_order_preparing',
      { p_order_id: orderId, p_vendor_user_id: vendorUserId },
    );

    if (error) {
      if (error.code === 'P0001') {
        throw new BadRequestException(error.message);
      }
      this.logger.error(`Preparing failed: ${error.code} ${error.message}`);
      throw new InternalServerErrorException('Could not update the order');
    }

    return data;
  }

  async markReady(vendorUserId: string, orderId: string) {
    const { data, error } = await this.supabase.admin.rpc('mark_order_ready', {
      p_order_id: orderId,
      p_vendor_user_id: vendorUserId,
    });

    if (error) {
      if (error.code === 'P0001') {
        throw new BadRequestException(error.message);
      }
      this.logger.error(`Ready failed: ${error.code} ${error.message}`);
      throw new InternalServerErrorException('Could not update the order');
    }

    return data;
  }
}