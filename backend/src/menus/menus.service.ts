import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

// Explicit columns only. Never select('*') on a public route.
const MENU_FIELDS =
  'id, vendor_id, name, description, price_kobo, image, is_popular';

type MenuRow = {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  price_kobo: number | string;
  image: string | null;
  is_popular: boolean;
  vendors?: { name: string } | { name: string }[] | null;
};

@Injectable()
export class MenusService {
  constructor(private readonly supabase: SupabaseService) {}

  private shape(item: MenuRow) {
    return {
      _id: item.id,
      vendorId: item.vendor_id,
      name: item.name,
      description: item.description,
      price: Number(item.price_kobo) / 100,
      image: item.image,
      isPopular: item.is_popular,
    };
  }

  async getVendorMenu(vendorId: string) {
    // The inner join limits results to verified vendors only.
    const { data, error } = await this.supabase.admin
      .from('menu_items')
      .select(`${MENU_FIELDS}, vendors!inner ( is_verified )`)
      .eq('vendor_id', vendorId)
      .eq('vendors.is_verified', true)
      .limit(300);

    if (error) throw new InternalServerErrorException('Could not load menu');

    const rows = (data ?? []) as unknown as MenuRow[];
    return { success: true, data: { items: rows.map((r) => this.shape(r)) } };
  }

  async getAllMenuItems() {
    const { data, error } = await this.supabase.admin
      .from('menu_items')
      .select(`${MENU_FIELDS}, vendors!inner ( name, is_verified )`)
      .eq('vendors.is_verified', true)
      .limit(500);

    if (error) {
      throw new InternalServerErrorException('Could not load food items');
    }

    const rows = (data ?? []) as unknown as MenuRow[];
    const items = rows.map((r) => {
      const v = Array.isArray(r.vendors) ? r.vendors[0] : r.vendors;
      return { ...this.shape(r), vendorName: v?.name || 'Vendor' };
    });
    return { success: true, data: { items } };
  }
}