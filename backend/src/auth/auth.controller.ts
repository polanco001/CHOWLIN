import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // Rate-limited hard: this endpoint must not become a username scraper.
  @Get('username-available')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  checkUsername(@Query('username') username: string) {
    return this.authService.isUsernameAvailable(username);
  }

  @Get('delivery-zones')
  getDeliveryZones() {
    return this.authService.getDeliveryZones();
  }
}