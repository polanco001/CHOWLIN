import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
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
import { PaymentsModule } from './payments/payments.module';
import { PlatformModule } from './platform/platform.module';
import { AuthGuard } from './auth/auth.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config: Record<string, unknown>) => {
        // Flutterwave keys are optional: the provider warns at startup and
        // fails only when actually used, so Bachs-only deployments can boot.
        for (const key of ['SUPABASE_URL', 'SUPABASE_SECRET_KEY']) {
          if (!config[key]) {
            throw new Error(`Missing required environment variable: ${key}`);
          }
        }
        return config;
      },
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    ScheduleModule.forRoot(),
    SupabaseModule,
    AdsModule,
    VendorsModule,
    MenusModule,
    WalletModule,
    PaymentsModule,
    PlatformModule,
    AuthModule,
    MeModule,
  ],
  controllers: [AppController, HealthController, OrdersController],
  providers: [
    AppService,
    OrdersService,
    OrderExpiryService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}