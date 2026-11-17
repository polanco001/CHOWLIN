import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

type ZoneRef = { name: string } | { name: string }[] | null;

@Injectable()
export class VendorsService {
  constructor(private readonly supabase: SupabaseService) {}

  async getVendors() {
    const { data, error } = await this.supabase.admin
      .from('vendors')
      .select(
        'id, name, image, zone, zone_id, rating, time, is_open, is_popular, is_verified, tags, description, delivery_zones ( name )',
      )
      .eq('is_verified', true)
      .order('is_popular', { ascending: false })
      .order('rating', { ascending: false })
      .limit(100);

    if (error) {
      throw new InternalServerErrorException('Could not load vendors');
    }

    const rows = (data ?? []) as unknown as Array<
      Record<string, unknown> & { delivery_zones: ZoneRef }
    >;

    const vendors = rows.map((v) => {
      const z = Array.isArray(v.delivery_zones)
        ? v.delivery_zones[0]
        : v.delivery_zones;
      return {
        _id: v.id,
        name: v.name,
        image: v.image,
        zone: z?.name ?? (v.zone as string | null),
        zoneId: v.zone_id,
        rating: Number(v.rating),
        time: v.time,
        isOpen: v.is_open,
        isPopular: v.is_popular,
        isVerified: v.is_verified,
        tags: v.tags,
        description: v.description,
      };
    });

    return { success: true, data: { vendors } };
  }
}