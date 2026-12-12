import { Public } from '../auth/public.decorator';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { InitializePaymentDto } from './payments.dto';
import { PaymentsService } from './payments.service';

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
  ) {}

  @Post('initialize')
  @Roles('customer')
  initialize(
    @Req() req: { user: AuthUser },
    @Body() dto: InitializePaymentDto,
  ) {
    return this.paymentsService.initializePayment(
      req.user.id,
      dto,
    );
  }

  @Get('current')
  @Roles('customer')
  getCurrentPayment(
    @Req() req: { user: AuthUser },
    @Query('orderId', new ParseUUIDPipe({ optional: true }))
    orderId?: string,
  ) {
    return this.paymentsService.getCurrentPayment(
      req.user.id,
      orderId,
    );
  }

  @Get('status')
  @Roles('customer')
  getPaymentStatus(
    @Req() req: { user: AuthUser },
    @Query('reference') reference: string,
  ) {
    return this.paymentsService.getPaymentStatus(
      req.user.id,
      reference,
    );
  }

  @Post('webhook/flutterwave')
  @Public()
  @SkipThrottle()
  @HttpCode(HttpStatus.OK)
  flutterwaveWebhook(
    @Headers('verif-hash') hash: string,
    @Body() payload: Record<string,any>,
  ) {
    return this.paymentsService.handleFlutterwaveWebhook(
      hash,
      payload,
    );
  }

  @Post('webhook/bachs')
  @Public()
  @SkipThrottle()
  @HttpCode(HttpStatus.OK)
  bachsWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers() headers: Record<
      string,
      string | string[] | undefined
    >,
  ) {
    if (!req.rawBody || req.rawBody.length === 0) {
      throw new ServiceUnavailableException(
        'Bachs webhook raw request body is unavailable',
      );
    }

    return this.paymentsService.handleBachsWebhook(
      req.rawBody,
      headers,
    );
  }
}