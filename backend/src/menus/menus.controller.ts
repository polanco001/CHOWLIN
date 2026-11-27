import { Public } from '../auth/public.decorator';
import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { MenusService } from './menus.service';

@Public()
@Controller()
export class MenusController {
  constructor(private readonly menusService: MenusService) {}

  @Get('vendors/:vendorId/menu')
  async getVendorMenu(@Param('vendorId', new ParseUUIDPipe()) vendorId: string) {
    return this.menusService.getVendorMenu(vendorId);
  }

  @Get('menus')
  async getAllMenuItems() {
    return this.menusService.getAllMenuItems();
  }
}