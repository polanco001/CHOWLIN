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

  // One helper for every database call. Business-rule errors (P0001)
  // become 400s. A wrong code comes back as ok:false and becomes a 400 too.
  private async call(
    fn: string,
    args: Record<string, unknown>,
    failMessage: string,
  ) {
    const { data, error } = await this.supabase.admin.rpc(fn, args);

    if (error) {
      if (error.code === 'P0001') {
        throw new BadRequestException(error.message);
      }
      this.logger.error(`${fn} failed: ${error.code} ${error.message}`);
      throw new InternalServerErrorException(failMessage);
    }

    if (data && data.ok === false) {
      throw new BadRequestException(
        `${data.error}. Attempts left: ${data.attempts_left}`,
      );
    }

    return data;
  }

  checkout(customerId: string, dto: CheckoutDto) {
    return this.call(
      'create_order',
      {
        p_customer_id: customerId,
        p_vendor_id: dto.vendorId,
        p_items: dto.items.map((i) => ({
          menu_item_id: i.menuItemId,
          quantity: i.quantity,
        })),
        p_delivery_address: dto.deliveryAddress,
        p_delivery_note: dto.deliveryNote ?? null,
        p_delivery_fee_kobo: FLAT_DELIVERY_FEE_KOBO,
      },
      'Could not create your order',
    );
  }

  payWithCredit(customerId: string, orderId: string) {
    return this.call(
      'pay_order_with_wallet',
      { p_order_id: orderId, p_customer_id: customerId },
      'Could not complete payment',
    );
  }

  cancelOrder(customerId: string, orderId: string) {
    return this.call(
      'cancel_order',
      { p_order_id: orderId, p_customer_id: customerId },
      'Could not cancel the order',
    );
  }

  acceptOrder(vendorUserId: string, orderId: string) {
    return this.call(
      'accept_order',
      { p_order_id: orderId, p_vendor_user_id: vendorUserId },
      'Could not accept the order',
    );
  }

  rejectOrder(vendorUserId: string, orderId: string, reason: string) {
    return this.call(
      'reject_order',
      {
        p_order_id: orderId,
        p_vendor_user_id: vendorUserId,
        p_reason: reason,
      },
      'Could not reject the order',
    );
  }

  markPreparing(vendorUserId: string, orderId: string) {
    return this.call(
      'mark_order_preparing',
      { p_order_id: orderId, p_vendor_user_id: vendorUserId },
      'Could not update the order',
    );
  }

  markReady(vendorUserId: string, orderId: string) {
    return this.call(
      'mark_order_ready',
      { p_order_id: orderId, p_vendor_user_id: vendorUserId },
      'Could not update the order',
    );
  }

  claimOrder(riderId: string, orderId: string) {
    return this.call(
      'claim_order',
      { p_order_id: orderId, p_rider_id: riderId },
      'Could not claim the order',
    );
  }

  pickupOrder(riderId: string, orderId: string, code: string) {
    return this.call(
      'pickup_order',
      { p_order_id: orderId, p_rider_id: riderId, p_code: code },
      'Could not pick up the order',
    );
  }

  startDelivery(riderId: string, orderId: string) {
    return this.call(
      'start_delivery',
      { p_order_id: orderId, p_rider_id: riderId },
      'Could not update the order',
    );
  }

  deliverOrder(riderId: string, orderId: string, code: string) {
    return this.call(
      'deliver_order',
      { p_order_id: orderId, p_rider_id: riderId, p_code: code },
      'Could not complete the delivery',
    );
  }
}