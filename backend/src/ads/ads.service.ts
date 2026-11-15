import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class AdsService {
  constructor(private readonly supabase: SupabaseService) {}

  async getActiveAds() {
    const { data, error } = await this.supabase.admin
      .from('ads')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (error) {
      throw new InternalServerErrorException('Could not load ads');
    }

    return { success: true, data: { ads: data } };
  }
}