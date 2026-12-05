
import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { FlutterwaveProvider } from './providers/flutterwave.provider';
import { BachsProvider } from './providers/bachs.provider';

@Module({
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PaymentReconciliationService,
    FlutterwaveProvider,
    BachsProvider,
  ],
})
export class PaymentsModule {}
