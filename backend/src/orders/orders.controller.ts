import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { CancelOrderDto } from './cancel-order.dto';
import { CheckoutDto } from './checkout.dto';
import { DeliveryCodeDto } from './delivery-code.dto';
import { PickupCodeDto } from './pickup-code.dto';
import { ReasonDto } from './reason.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  // ── Static routes FIRST ─────────────────────────────────────────
  @Get('my-orders')
  @UseGuards(AuthGuard)
  @Roles('customer')
  myOrders(@Req() req: { user: AuthUser }) {
    return this.orders.getMyOrders(req.user.id);
  }

  @Get('open')
  @UseGuards(AuthGuard)
  @Roles('rider')
  open() {
    return this.orders.openOrders();
  }

  @Post('checkout')
  @UseGuards(AuthGuard)
  @Roles('customer')
  checkout(@Req() req: { user: AuthUser }, @Body() dto: CheckoutDto) {
    return this.orders.checkout(req.user.id, dto);
  }

  // ── Dynamic routes AFTER ────────────────────────────────────────
  @Get(':orderId')
  @UseGuards(AuthGuard)
  @Roles('customer')
  getOrderDetails(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.getOrderDetails(req.user.id, orderId);
  }

  @Post(':orderId/pay-with-credit')
  @UseGuards(AuthGuard)
  @Roles('customer')
  payWithCredit(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.payWithCredit(req.user.id, orderId);
  }

  @Post(':orderId/cancel')
  @UseGuards(AuthGuard)
  @Roles('customer')
  cancel(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: CancelOrderDto,
  ) {
    const reason = dto.notes ? `${dto.reason}: ${dto.notes}` : dto.reason;
    return this.orders.cancelOrder(req.user.id, orderId, reason);
  }

  // ── Vendor actions ─────────────────────────────────────────────
  @Post(':orderId/accept')
  @UseGuards(AuthGuard)
  @Roles('vendor')
  accept(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.acceptOrder(req.user.id, orderId);
  }

  @Post(':orderId/reject')
  @UseGuards(AuthGuard)
  @Roles('vendor')
  reject(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: ReasonDto,
  ) {
    return this.orders.rejectOrder(req.user.id, orderId, dto.reason);
  }

  @Post(':orderId/preparing')
  @UseGuards(AuthGuard)
  @Roles('vendor')
  preparing(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.markPreparing(req.user.id, orderId);
  }

  @Post(':orderId/ready')
  @UseGuards(AuthGuard)
  @Roles('vendor')
  ready(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.markReady(req.user.id, orderId);
  }

  // ── Rider actions ──────────────────────────────────────────────
  @Post(':orderId/claim')
  @UseGuards(AuthGuard)
  @Roles('rider')
  claim(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.claimOrder(req.user.id, orderId);
  }

  @Post(':orderId/pickup')
  @UseGuards(AuthGuard)
  @Roles('rider')
  pickup(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: PickupCodeDto,
  ) {
    return this.orders.pickupOrder(req.user.id, orderId, dto.code);
  }

  @Post(':orderId/on-the-way')
  @UseGuards(AuthGuard)
  @Roles('rider')
  onTheWay(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.startDelivery(req.user.id, orderId);
  }

  @Post(':orderId/deliver')
  @UseGuards(AuthGuard)
  @Roles('rider')
  deliver(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: DeliveryCodeDto,
  ) {
    return this.orders.deliverOrder(req.user.id, orderId, dto.code);
  }
}