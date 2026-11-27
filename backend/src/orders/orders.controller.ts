
import { Throttle } from '@nestjs/throttler';
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import type { AuthUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';

import { CancelOrderDto } from './cancel-order.dto';
import { CheckoutDto } from './checkout.dto';
import { DeliveryCodeDto } from './delivery-code.dto';
import { PickupCodeDto } from './pickup-code.dto';
import { QuoteQueryDto } from './quote.dto';
import { ReasonDto } from './reason.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  // ── Customer and static routes ────────────────────────────────

  @Get('my-orders')
  @Roles('customer')
  myOrders(@Req() req: { user: AuthUser }) {
    return this.orders.getMyOrders(req.user.id);
  }

  @Get('open')
  @Roles('rider')
  open() {
    return this.orders.openOrders();
  }

  @Get('quote')
  @Roles('customer')
  quote(@Query() dto: QuoteQueryDto) {
    return this.orders.quote(dto);
  }

  @Post('checkout')
  @Roles('customer')
  checkout(
    @Req() req: { user: AuthUser },
    @Body() dto: CheckoutDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.orders.checkout(
      req.user.id,
      dto,
      idempotencyKey,
    );
  }

  // ── Customer order details and actions ────────────────────────

  @Get(':orderId')
  @Roles('customer')
  getOrderDetails(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    // OrdersService verifies ownership before returning order details.
    // The customer's delivery code remains visible in order history.
    return this.orders.getOrderDetails(req.user.id, orderId);
  }

  @Post(':orderId/pay-with-credit')
  @Roles('customer')
  payWithCredit(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.payWithCredit(req.user.id, orderId);
  }

  @Post(':orderId/cancel')
  @Roles('customer')
  cancel(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: CancelOrderDto,
  ) {
    const reason = dto.notes
      ? `${dto.reason}: ${dto.notes}`
      : dto.reason;

    return this.orders.cancelOrder(
      req.user.id,
      orderId,
      reason,
    );
  }

  // ── Vendor actions ────────────────────────────────────────────

  @Post(':orderId/accept')
  @Roles('vendor')
  accept(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.acceptOrder(req.user.id, orderId);
  }

  @Post(':orderId/reject')
  @Roles('vendor')
  reject(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: ReasonDto,
  ) {
    return this.orders.rejectOrder(
      req.user.id,
      orderId,
      dto.reason,
    );
  }

  @Post(':orderId/preparing')
  @Roles('vendor')
  preparing(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.markPreparing(req.user.id, orderId);
  }

  @Post(':orderId/ready')
  @Roles('vendor')
  ready(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.markReady(req.user.id, orderId);
  }

  // ── Rider actions ─────────────────────────────────────────────

  @Post(':orderId/claim')
  @Roles('rider')
  claim(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.claimOrder(req.user.id, orderId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post(':orderId/pickup')
  @Roles('rider')
  pickup(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: PickupCodeDto,
  ) {
    return this.orders.pickupOrder(
      req.user.id,
      orderId,
      dto.code,
    );
  }

  @Post(':orderId/on-the-way')
  @Roles('rider')
  onTheWay(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.startDelivery(
      req.user.id,
      orderId,
    );
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post(':orderId/deliver')
  @Roles('rider')
  deliver(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: DeliveryCodeDto,
  ) {
    return this.orders.deliverOrder(
      req.user.id,
      orderId,
      dto.code,
    );
  }
}
