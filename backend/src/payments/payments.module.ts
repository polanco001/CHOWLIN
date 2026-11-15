import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { FlutterwaveProvider } from './providers/flutterwave.provider';

@Module({
  controllers: [PaymentsController],
  providers: [PaymentsService, FlutterwaveProvider],
})
export class PaymentsModule {}