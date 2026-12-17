
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { SupabaseService } from '../supabase/supabase.service';
import { CheckoutDto } from './checkout.dto';
import { QuoteQueryDto } from './quote.dto';

// Customer-facing column allow-lists. NEVER select('*') on orders.
const ORDER_LIST_FIELDS = [
  'id',
  'status',
  'total_kobo',
  'created_at',
  'delivered_at',
  'cancelled_at',
].join(', ');

const ORDER_DETAIL_FIELDS = [
  'id',
  'customer_id',
  'vendor_id',
  'status',
  'subtotal_kobo',
  'delivery_fee_kobo',
  'service_fee_kobo',
  'total_kobo',
  'delivery_address',
  'delivery_note',
  'customer_phone',
  'drop_off_name',
  'delivery_zone_id',
  'vendor_deadline_at',
  'paid_at',
  'created_at',
  'accepted_at',
  'ready_at',
  'picked_up_at',
  'delivered_at',
  'cancelled_at',
].join(', ');

const ORDER_ITEM_FIELDS = [
  'id',
  'order_id',
  'menu_item_id',
  'name',
  'unit_price_kobo',
  'quantity',
  'line_total_kobo',
].join(', ');

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// 0xxxxxxxxxx, the same format PATCH /me stores.
function normalisePhone(phone: string): string {
  if (phone.startsWith('+234')) return '0' + phone.slice(4);
  if (phone.startsWith('234')) return '0' + phone.slice(3);
  return phone;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  // Stops two simultaneous taps with the same key on this server instance.
  private readonly inflight = new Set<string>();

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
      const d = data as {
        error?: string;
        attempts_left?: number;
      };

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
    // Verify ownership before retrieving any order information or delivery code.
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

    const order = orderRow as unknown as Record<string, unknown>;

    // Always retrieve the same delivery code for the customer who owns this order.
    // The code remains visible after delivery or cancellation.
    const { data: codeRow, error: codeError } = await this.supabase.admin
      .from('order_delivery_codes')
      .select('code')
      .eq('order_id', orderId)
      .maybeSingle();

    if (codeError) {
      this.logger.error(
        `getOrderDetails delivery code failed: ${codeError.message}`,
      );
      throw new InternalServerErrorException('Could not load delivery code');
    }

    const deliveryCode =
      (codeRow as { code?: string } | null)?.code ?? null;

    return Object.assign({}, order, {
      order_items: items ?? [],
      delivery_code: deliveryCode,
    });
  }

  // The delivery fee for a vendor and drop-off point, calculated by the database.
  quote(dto: QuoteQueryDto) {
    return this.call(
      'quote_delivery',
      {
        p_vendor_id: dto.vendorId,
        p_drop_off_point_id: dto.dropOffPointId,
      },
      'Could not get a delivery quote',
    );
  }

  // The database handles idempotency and order creation in one transaction.
  async checkout(
    customerId: string,
    dto: CheckoutDto,
    idempotencyKey?: string,
  ) {
    if (
      idempotencyKey !== undefined &&
      !UUID_RE.test(idempotencyKey)
    ) {
      throw new BadRequestException('Idempotency-Key must be a UUID');
    }

    const lockKey = idempotencyKey
      ? `${customerId}:${idempotencyKey}`
      : null;

    if (lockKey) {
      if (this.inflight.has(lockKey)) {
        throw new ConflictException('This order is already being created');
      }

      this.inflight.add(lockKey);
    }

    try {
      if (idempotencyKey) {
        const { data: existing, error: lookupError } =
          await this.supabase.admin
            .from('orders')
            .select(
              'id, status, subtotal_kobo, delivery_fee_kobo, service_fee_kobo, total_kobo',
            )
            .eq('customer_id', customerId)
            .eq('idempotency_key', idempotencyKey)
            .maybeSingle();

        if (lookupError) {
          this.logger.error(
            `Checkout idempotency lookup failed: ${lookupError.message}`,
          );

          throw new InternalServerErrorException(
            'Could not verify an existing order',
          );
        }

        if (existing) {
          return {
            order_id: existing.id,
            status: existing.status,
            subtotal_kobo: existing.subtotal_kobo,
            delivery_fee_kobo: existing.delivery_fee_kobo,
            service_fee_kobo: existing.service_fee_kobo,
            total_kobo: existing.total_kobo,
          };
        }
      }

      return await this.call(
        'create_order',
        {
          p_customer_id: customerId,
          p_vendor_id: dto.vendorId,
          p_items: dto.items.map((item) => ({
            menu_item_id: item.menuItemId,
            quantity: item.quantity,
          })),
          p_drop_off_point_id: dto.dropOffPointId,
          p_delivery_address: dto.deliveryAddress,
          p_delivery_note: dto.deliveryNote ?? null,
          p_customer_phone: normalisePhone(dto.phone),
          p_idempotency_key: idempotencyKey ?? null,
        },
        'Could not create your order',
      );
    } finally {
      if (lockKey) {
        this.inflight.delete(lockKey);
      }
    }
  }

  openOrders() {
    return this.call(
      'list_open_orders',
      {},
      'Could not load open orders',
    );
  }

  payWithCredit(customerId: string, orderId: string) {
    return this.call(
      'pay_order_with_wallet',
      {
        p_order_id: orderId,
        p_customer_id: customerId,
      },
      'Could not complete payment',
    );
  }

  async cancelOrder(
    customerId: string,
    orderId: string,
    reason?: string,
    notes?: string,
  ) {
    const result = await this.call(
      'cancel_order',
      {
        p_order_id: orderId,
        p_customer_id: customerId,
      },
      'Could not cancel the order',
    );

    // Needs the cancellation_reason column from the migration file.
    // Try reason+notes first; fall back to the plain reason id so the
    // save still works if the column is an enum or has a constraint.
    if (reason) {
      const candidates = notes ? [`${reason}: ${notes}`, reason] : [reason];

      for (const value of candidates) {
        const { error } = await this.supabase.admin
          .from('orders')
          .update({ cancellation_reason: value })
          .eq('id', orderId)
          .eq('customer_id', customerId);

        if (!error) return result;

        this.logger.warn(
          `Could not save cancellation reason for order ${orderId}: ${error.message}`,
        );
      }
    }

    return result;
  }

  acceptOrder(vendorUserId: string, orderId: string) {
    return this.call(
      'accept_order',
      {
        p_order_id: orderId,
        p_vendor_user_id: vendorUserId,
      },
      'Could not accept the order',
    );
  }

  rejectOrder(
    vendorUserId: string,
    orderId: string,
    reason: string,
  ) {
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
      {
        p_order_id: orderId,
        p_vendor_user_id: vendorUserId,
      },
      'Could not update the order',
    );
  }

  markReady(vendorUserId: string, orderId: string) {
    return this.call(
      'mark_order_ready',
      {
        p_order_id: orderId,
        p_vendor_user_id: vendorUserId,
      },
      'Could not update the order',
    );
  }

  claimOrder(riderId: string, orderId: string) {
    return this.call(
      'claim_order',
      {
        p_order_id: orderId,
        p_rider_id: riderId,
      },
      'Could not claim the order',
    );
  }

  pickupOrder(riderId: string, orderId: string, code: string) {
    return this.call(
      'pickup_order',
      {
        p_order_id: orderId,
        p_rider_id: riderId,
        p_code: code,
      },
      'Could not pick up the order',
    );
  }

  startDelivery(riderId: string, orderId: string) {
    return this.call(
      'start_delivery',
      {
        p_order_id: orderId,
        p_rider_id: riderId,
      },
      'Could not update the order',
    );
  }

  deliverOrder(riderId: string, orderId: string, code: string) {
    return this.call(
      'deliver_order',
      {
        p_order_id: orderId,
        p_rider_id: riderId,
        p_code: code,
      },
      'Could not complete the delivery',
    );
  }
}
