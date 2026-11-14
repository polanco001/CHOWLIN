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

  @Post(':orderId/accept')
  @UseGuards(AuthGuard)
  @Roles('vendor')
  accept(
    @Req() req: { user: AuthUser },
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    return this.orders.acceptOrder(req.user.id, orderId);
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
}