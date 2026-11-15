import {
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SupabaseService } from './supabase/supabase.service';

@Injectable()
export class AppService {
  private readonly logger = new Logger(AppService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  getHello(): string {
    return 'Chowlin API is running!';
  }

  async getHealth() {
    try {
      const { error } = await this.supabaseService.admin
        .from('profiles')
        .select('id')
        .limit(1);

      if (error) {
        this.logger.error(
          `Health check DB failure: ${error.code} - ${error.message}`,
        );
        throw new ServiceUnavailableException({
          status: 'unhealthy',
          database: 'disconnected',
        });
      }

      return {
        status: 'healthy',
        database: 'connected',
        service: 'Chowlin API',
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      this.logger.error(
        'Unexpected health check error',
        error instanceof Error ? error.stack : undefined,
      );
      throw new InternalServerErrorException('Unable to complete health check');
    }
  }
}