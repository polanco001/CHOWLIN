import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { MeController } from './auth/me.controller';
import { HealthController } from './health/health.controller';
import { OrderExpiryService } from './orders/order-expiry.service';
import { OrdersController } from './orders/orders.controller';
import { OrdersService } from './orders/orders.service';
import { SupabaseModule } from './supabase/supabase.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config: Record<string, unknown>) => {
        for (const key of ['SUPABASE_URL', 'SUPABASE_SECRET_KEY']) {
          if (!config[key]) {
            throw new Error(`Missing required environment variable: ${key}`);
          }
        }
        return config;
      },
    }),
    ScheduleModule.forRoot(),
    SupabaseModule,
  ],
  controllers: [AppController, HealthController, MeController, OrdersController],
  providers: [AppService, OrdersService, OrderExpiryService],
})
export class AppModule {}