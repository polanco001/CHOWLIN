import { Public } from '../auth/public.decorator';
import { Controller, Get } from '@nestjs/common';
import { PlatformService } from './platform.service';

// Public, non-sensitive platform metadata. Credentials are never returned.
@Public()
@Controller('app')
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get('config')
  getConfig() {
    return this.platform.getAppConfig();
  }

  @Get('cancellation-reasons')
  getCancellationReasons() {
    return this.platform.getCancellationReasons();
  }
}