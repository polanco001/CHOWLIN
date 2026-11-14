import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class OrderExpiryService {
  private readonly logger = new Logger(OrderExpiryService.name);
  private running = false;

  constructor(private readonly supabase: SupabaseService) {}

  @Cron(CronExpression.EVERY_30_SECONDS)
  async expireOverdueOrders() {
    // Do not start a new sweep while the previous one is still running.
    if (this.running) return;
    this.running = true;

    try {
      const { data, error } = await this.supabase.admin.rpc(
        'expire_overdue_orders',
      );

      if (error) {
        this.logger.error(`Expiry sweep failed: ${error.code} ${error.message}`);
        return;
      }

      const expired = (data ?? []) as Array<{
        order_id: string;
        refunded_kobo: number;
      }>;

      for (const o of expired) {
        this.logger.log(
          `Order ${o.order_id} expired. Refunded ${o.refunded_kobo} kobo to Chowlin Credit`,
        );
      }
    } finally {
      this.running = false;
    }
  }
}