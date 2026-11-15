import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;

@Injectable()
export class AuthService {
  constructor(private readonly supabase: SupabaseService) {}

  async isUsernameAvailable(username: string) {
    if (!username || typeof username !== 'string') {
      throw new BadRequestException('Username is required');
    }
    const clean = username.trim().toLowerCase();

    if (!USERNAME_PATTERN.test(clean)) {
      return {
        success: true,
        data: {
          username: clean,
          available: false,
          reason:
            'Username must be 3–24 characters: lowercase letters, numbers, underscores',
        },
      };
    }

    const { data, error } = await this.supabase.admin
      .from('profiles')
      .select('id')
      .eq('username', clean)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      throw new InternalServerErrorException('Could not check username');
    }

    return {
      success: true,
      data: { username: clean, available: !data },
    };
  }

  async getDeliveryZones() {
    const { data, error } = await this.supabase.admin
      .from('delivery_zones')
      .select('id, name, fee_kobo, is_active')
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (error) {
      throw new InternalServerErrorException('Could not load delivery zones');
    }

    return { success: true, data: { zones: data ?? [] } };
  }
}