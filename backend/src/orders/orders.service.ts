import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { CheckoutDto } from './checkout.dto';

// Customer-facing column allow-lists. NEVER select('*') on orders.
const ORDER_LIST_FIELDS = [
  'id',
  'status',
  'total_kobo',
  'payment_method',
  'payment_status',
  'created_at',
  'delivered_at',
  'cancelled_at',
].join(', ');

const ORDER_DETAIL_FIELDS = [
  'id',
  'customer_id',
  'vendor_id',
  'rider_id',
  'status',
  'subtotal_kobo',
  'delivery_fee_kobo',
  'service_fee_kobo',
  'total_kobo',
  'payment_method',
  'payment_status',
  'delivery_address',
  'delivery_note',
  'customer_phone',
  'delivery_code',
  'delivery_zone_id',
  'created_at',
  'accepted_at',
  'ready_at',
  'picked_up_at',
  'delivered_at',
  'cancelled_at',
  'cancellation_reason',
].join(', ');

const ORDER_ITEM_FIELDS = [
  'id',
  'order_id',
  'menu_item_id',
  'name',
  'unit_price_kobo',
  'quantity',
  'subtotal_kobo',
].join(', ');

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(private readonly supabase: SupabaseService) {}

  private async call<T = unknown>(
    fn: string,
    args: Record<string, unknown>,
    failMessage: string,
  ): Promise<T> {
    const { data, error } = await this.supabase.admin.rpc(fn, args);

    if (error) {
      if (error.code === 'P0001') {
        throw new BadRequestException(error.message);
      }
      this.logger.error(`${fn} failed: ${error.code} ${error.message}`);
      throw new InternalServerErrorException(failMessage);
    }

    if (
      data &&
      typeof data === 'object' &&
      'ok' in (data as Record<string, unknown>) &&
      (data as { ok?: boolean }).ok === false
    ) {
      const d = data as { error?: string; attempts_left?: number };
      throw new BadRequestException(
        d.attempts_left !== undefined
          ? `${d.error ?? 'Operation failed'}. Attempts left: ${d.attempts_left}`
          : (d.error ?? 'Operation failed'),
      );
    }

    return data as T;
  }

  async getMyOrders(customerId: string) {
    const { data, error } = await this.supabase.admin
      .from('orders')
      .select(`${ORDER_LIST_FIELDS}, vendors ( name, image )`)
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      this.logger.error(`getMyOrders failed: ${error.message}`);
      throw new InternalServerErrorException('Could not load your orders');
    }

    return (data ?? []) as unknown as Array<Record<string, unknown>>;
  }

  async getOrderDetails(customerId: string, orderId: string) {
    const { data: orderRow, error: orderError } = await this.supabase.admin
      .from('orders')
      .select(`${ORDER_DETAIL_FIELDS}, vendors ( name, image )`)
      .eq('id', orderId)
      .eq('customer_id', customerId)
      .single();

    if (orderError || !orderRow) {
      throw new NotFoundException('Order not found');
    }

    const { data: items, error: itemsError } = await this.supabase.admin
      .from('order_items')
      .select(ORDER_ITEM_FIELDS)
      .eq('order_id', orderId);

    if (itemsError) {
      this.logger.error(`getOrderDetails items failed: ${itemsError.message}`);
      throw new InternalServerErrorException('Could not load order items');
    }

    // Supabase's template-literal select parser can't resolve dynamic strings
    // and returns a ParserError<...> type. Cast through `unknown` first — that's
    // the compiler-recommended escape hatch for structurally unrelated types.
    const order = orderRow as unknown as Record<string, unknown>;

    return Object.assign({}, order, { order_items: items ?? [] });
  }

  async checkout(customerId: string, dto: CheckoutDto) {
    // Server-side zone → fee lookup. Client NEVER supplies the amount.
    const { data: zone, error: zoneError } = await this.supabase.admin
      .from('delivery_zones')
      .select('id, fee_kobo, is_active')
      .eq('id', dto.deliveryZoneId)
      .single();

    if (zoneError || !zone) {
      throw new BadRequestException('Invalid delivery zone');
    }
    if (!zone.is_active) {
      throw new BadRequestException('Delivery zone is not currently available');
    }

    return this.call(
      'create_order',
      {
        p_customer_id: customerId,
        p_vendor_id: dto.vendorId,
        p_items: dto.items.map((i) => ({
          menu_item_id: i.menuItemId,
          quantity: i.quantity,
        })),
        p_delivery_zone_id: dto.deliveryZoneId,
        p_delivery_address: dto.deliveryAddress,
        p_delivery_note: dto.deliveryNote ?? null,
        p_delivery_fee_kobo: zone.fee_kobo,
        p_customer_phone: dto.phone,
      },
      'Could not create your order',
    );
  }

  openOrders() {
    return this.call('list_open_orders', {}, 'Could not load open orders');
  }

  payWithCredit(customerId: string, orderId: string) {
    return this.call(
      'pay_order_with_wallet',
      { p_order_id: orderId, p_customer_id: customerId },
      'Could not complete payment',
    );
  }

  cancelOrder(customerId: string, orderId: string, reason: string) {
    return this.call(
      'cancel_order',
      {
        p_order_id: orderId,
        p_customer_id: customerId,
        p_reason: reason,
      },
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