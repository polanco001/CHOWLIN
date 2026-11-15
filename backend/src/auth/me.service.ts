import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { UpdateMeDto } from './me.dto';

@Injectable()
export class MeService {
  constructor(private readonly supabase: SupabaseService) {}

  async updateProfile(userId: string, dto: UpdateMeDto) {
    const patch: Record<string, unknown> = {};

    if (dto.full_name !== undefined) patch.full_name = dto.full_name.trim();

    if (dto.phone !== undefined) {
      const phone = dto.phone.startsWith('+234')
        ? '0' + dto.phone.slice(4)
        : dto.phone.startsWith('234')
          ? '0' + dto.phone.slice(3)
          : dto.phone;
      patch.phone = phone;
    }

    if (dto.default_zone_id !== undefined) {
      const { data: zone } = await this.supabase.admin
        .from('delivery_zones')
        .select('id')
        .eq('id', dto.default_zone_id)
        .eq('is_active', true)
        .single();
      if (!zone) throw new BadRequestException('Delivery zone not available');
      patch.default_zone_id = dto.default_zone_id;
    }

    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('Nothing to update');
    }

    const { error } = await this.supabase.admin
      .from('profiles')
      .update(patch)
      .eq('id', userId)
      .eq('status', 'active'); // belt-and-braces

    if (error) {
      throw new InternalServerErrorException('Could not update profile');
    }

    return { success: true };
  }
}