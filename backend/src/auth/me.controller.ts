import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import type { AuthUser } from './auth.guard';
import { MeService } from './me.service';
import { UpdateMeDto } from './me.dto';

@Controller('me')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  getMe(@Req() req: { user: AuthUser }) {
    return { success: true, data: req.user };
  }

  @Patch()
  updateMe(@Req() req: { user: AuthUser }, @Body() dto: UpdateMeDto) {
    return this.me.updateProfile(req.user.id, dto);
  }
}