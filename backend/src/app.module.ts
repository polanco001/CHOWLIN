import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { MeModule } from './auth/me.module';
import { HealthController } from './health/health.controller';
import { OrderExpiryService } from './orders/order-expiry.service';
import { OrdersController } from './orders/orders.controller';
import { OrdersService } from './orders/orders.service';
import { SupabaseModule } from './supabase/supabase.module';
import { AdsModule } from './ads/ads.module';
import { VendorsModule } from './vendors/vendors.module';
import { MenusModule } from './menus/menus.module';
import { WalletModule } from './wallet/wallet.module';
import { PaymentsModule } from './payments/payments.module'; // <--- THIS LINE

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config: Record<string, unknown>) => {
        for (const key of [
          'SUPABASE_URL',
          'SUPABASE_SECRET_KEY',
          'FLW_SECRET_KEY',
          'FLW_WEBHOOK_HASH',
        ]) {
          if (!config[key]) {
            throw new Error(`Missing required environment variable: ${key}`);
          }
        }
        return config;
      },
    }),
    ScheduleModule.forRoot(),
    SupabaseModule,
    AdsModule,
    VendorsModule,
    MenusModule,
    WalletModule,
    PaymentsModule, // <--- AND THIS LINE
    MeModule,
  ],
  controllers: [AppController, HealthController, OrdersController],
  providers: [AppService, OrdersService, OrderExpiryService],
})
export class AppModule {}