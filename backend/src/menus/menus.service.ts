import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class MenusService {
  constructor(private readonly supabase: SupabaseService) {}

  async getVendorMenu(vendorId: string) {
    const { data, error } = await this.supabase.admin
      .from('menu_items')
      .select('*')
      .eq('vendor_id', vendorId);

    if (error) throw new InternalServerErrorException('Could not load menu');

    const items = data.map((item) => ({
      _id: item.id,
      vendorId: item.vendor_id,
      name: item.name,
      description: item.description,
      price: Number(item.price_kobo) / 100,
      image: item.image,
      isPopular: item.is_popular,
    }));

    return { success: true, data: { items } };
  }

  async getAllMenuItems() {
    const { data, error } = await this.supabase.admin
      .from('menu_items')
      .select('*, vendors ( name )');

    if (error) throw new InternalServerErrorException('Could not load food items');

    const items = data.map((item) => ({
      _id: item.id,
      vendorId: item.vendor_id,
      vendorName: item.vendors?.name || 'Vendor',
      name: item.name,
      description: item.description,
      price: Number(item.price_kobo) / 100,
      image: item.image,
      isPopular: item.is_popular,
    }));

    return { success: true, data: { items } };
  }
}