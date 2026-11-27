
import { Public } from '../auth/public.decorator';
import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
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

  @Post('webhook/flutterwave')
  @Public()
  @SkipThrottle()
  @HttpCode(HttpStatus.OK)
  webhook(
    @Headers('verif-hash') hash: string,
    @Body() payload: any,
  ) {
    return this.paymentsService.handleFlutterwaveWebhook(
      hash,
      payload,
    );
  }
}
