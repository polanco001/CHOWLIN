import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { CheckoutDto } from './checkout.dto';
import { CodeDto } from './code.dto';
import { ReasonDto } from './reason.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post('checkout')
  @UseGuards(AuthGuard)
  @Roles('customer')
  checkout(@Req() req: { user: AuthUser }, @Body() dto: CheckoutDto) {
    return this.orders.checkout(req.user.id, dto);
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
  ) {
    return this.orders.cancelOrder(req.user.id, orderId);
  }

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
    @Body() dto: CodeDto,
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
    @Body() dto: CodeDto,
  ) {
    return this.orders.deliverOrder(req.user.id, orderId, dto.code);
  }
}