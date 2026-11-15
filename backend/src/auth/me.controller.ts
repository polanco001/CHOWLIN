import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import type { AuthUser } from './auth.guard';
import { MeService } from './me.service';
import { UpdateMeDto } from './me.dto';

@Controller('me')
@UseGuards(AuthGuard)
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