import { Public } from '../auth/public.decorator';
import {
  Controller,
  Get,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly supabase: SupabaseService) {}

  @Get()
  async check() {
    const { error } = await this.supabase.admin
      .from('payment_providers')
      .select('code')
      .limit(1);

    if (error) {
      this.logger.error(`Database check failed: ${error.message}`);
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'unreachable',
      });
    }

    return { status: 'ok', database: 'ok', time: new Date().toISOString() };
  }
}