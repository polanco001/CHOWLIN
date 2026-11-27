import { Public } from './public.decorator';
import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';

@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('username-available')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  checkUsername(@Query('username') username: string) {
    return this.authService.isUsernameAvailable(username);
  }

  @Get('delivery-zones')
  getDeliveryZones() {
    return this.authService.getDeliveryZones();
  }

  @Get('drop-off-points')
  getDropOffPoints() {
    return this.authService.getDropOffPoints();
  }
}