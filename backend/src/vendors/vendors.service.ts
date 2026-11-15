import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class VendorsService {
  constructor(private readonly supabase: SupabaseService) {}

  async getVendors() {
    const { data, error } = await this.supabase.admin
      .from('vendors')
      .select(
        'id, name, image, zone, rating, time, is_open, is_popular, is_verified, tags, description',
      )
      .eq('is_verified', true)
      .order('is_popular', { ascending: false })
      .order('rating', { ascending: false })
      .limit(100);

    if (error) {
      throw new InternalServerErrorException('Could not load vendors');
    }

    const vendors = (data ?? []).map((v) => ({
      _id: v.id,
      name: v.name,
      image: v.image,
      zone: v.zone,
      rating: Number(v.rating),
      time: v.time,
      isOpen: v.is_open,
      isPopular: v.is_popular,
      isVerified: v.is_verified,
      tags: v.tags,
      description: v.description,
    }));

    return { success: true, data: { vendors } };
  }
}