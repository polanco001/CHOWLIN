import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

// Explicit columns only. Never select('*') on a public route.
const AD_FIELDS = 'id, title, image_url, type, vendor_id, created_at';

@Injectable()
export class AdsService {
  constructor(private readonly supabase: SupabaseService) {}

  async getActiveAds() {
    const { data, error } = await this.supabase.admin
      .from('ads')
      .select(AD_FIELDS)
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (error) {
      throw new InternalServerErrorException('Could not load ads');
    }

    return { success: true, data: { ads: data } };
  }
}