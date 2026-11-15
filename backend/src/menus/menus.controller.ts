import { Controller, Get, Param } from '@nestjs/common';
import { MenusService } from './menus.service';

@Controller()
export class MenusController {
  constructor(private readonly menusService: MenusService) {}

  @Get('vendors/:vendorId/menu')
  async getVendorMenu(@Param('vendorId') vendorId: string) {
    return this.menusService.getVendorMenu(vendorId);
  }

  @Get('menus')
  async getAllMenuItems() {
    return this.menusService.getAllMenuItems();
  }
}