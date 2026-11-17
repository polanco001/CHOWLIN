import { Body, Controller, Headers, Post, Req, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { InitializePaymentDto } from './payments.dto';
import { PaymentsService } from './payments.service';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('initialize')
  @UseGuards(AuthGuard)
  @Roles('customer')
  initialize(
    @Req() req: { user: AuthUser },
    @Body() dto: InitializePaymentDto,
  ) {
    return this.paymentsService.initializePayment(req.user.id, dto);
  }

  @Post('webhook/flutterwave')
  @SkipThrottle()
  webhook(@Headers('verif-hash') hash: string, @Body() payload: any) {
    return this.paymentsService.handleFlutterwaveWebhook(hash, payload);
  }
}