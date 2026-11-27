import { Public } from '../auth/public.decorator';
import { Controller, Get } from '@nestjs/common';
import { VendorsService } from './vendors.service';

@Public()
@Controller('vendors')
export class VendorsController {
  constructor(private readonly vendorsService: VendorsService) {}

  @Get()
  async getVendors() {
    return this.vendorsService.getVendors();
  }
}