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
          reason: 'Username must be 3–24 characters: lowercase letters, numbers, underscores',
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
      .select('id, name, entry_mode')
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (error) {
      throw new InternalServerErrorException('Could not load delivery zones');
    }

    return { success: true, data: { zones: data ?? [] } };
  }

  async getDropOffPoints() {
    const { data, error } = await this.supabase.admin
      .from('drop_off_points')
      .select(
        'id, name, zone_id, directions, sort_order, delivery_zones!inner(name, is_active)',
      )
      .eq('is_active', true)
      .eq('delivery_zones.is_active', true)
      .order('sort_order', { ascending: true });

    if (error) {
      throw new InternalServerErrorException('Could not load drop-off points');
    }

    const rows = (data ?? []) as unknown as Array<{
      id: string;
      name: string;
      zone_id: string;
      directions: string | null;
      delivery_zones: { name: string } | { name: string }[] | null;
    }>;

    const dropOffPoints = rows.map((r) => {
      const z = Array.isArray(r.delivery_zones)
        ? r.delivery_zones[0]
        : r.delivery_zones;
      return {
        id: r.id,
        name: r.name,
        zone_id: r.zone_id,
        zone_name: z?.name ?? '',
        directions: r.directions,
      };
    });

    return { success: true, data: { dropOffPoints } };
  }
}