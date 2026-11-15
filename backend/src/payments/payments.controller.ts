import { Body, Controller, Post, Req, UseGuards, Headers } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthUser } from '../auth/auth.guard';
import { InitializePaymentDto } from './payments.dto';
import { PaymentsService } from './payments.service';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('initialize')
  @UseGuards(AuthGuard)
  initialize(@Req() req: { user: AuthUser }, @Body() dto: InitializePaymentDto) {
    return this.paymentsService.initializePayment(req.user.id, dto);
  }

  @Post('webhook/flutterwave')
  webhook(@Headers('verif-hash') hash: string, @Body() payload: any) {
    return this.paymentsService.handleFlutterwaveWebhook(hash, payload);
  }
}