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
    // The app sends only WHAT it wants. Prices, availability and totals
    // are all worked out inside the database, never taken from the app.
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
      // P0001 = a rule our own function raised, safe to show the customer.
      if (error.code === 'P0001') {
        throw new BadRequestException(error.message);
      }
      this.logger.error(`Checkout failed: ${error.code} ${error.message}`);
      throw new InternalServerErrorException('Could not create your order');
    }

    return data;
  }
}