
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PaymentsService } from './payments.service';

@Injectable()
export class WebhookProcessingService {
  private readonly logger = new Logger(
    WebhookProcessingService.name,
  );

  private running = false;

  constructor(
    private readonly paymentsService: PaymentsService,
  ) {}

  @Cron('*/10 * * * * *')
  async processDueWebhooks(): Promise<void> {
    if (this.running) return;

    this.running = true;

    try {
      await this.paymentsService.processDueWebhookEvents();
    } catch (error) {
      this.logger.error(
        `Webhook processing cycle failed: ${
          error instanceof Error
            ? error.message
            : 'Unknown error'
        }`,
      );
    } finally {
      this.running = false;
    }
  }
}
