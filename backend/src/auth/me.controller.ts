import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import type { AuthUser } from './auth.guard';

@Controller('me')
export class MeController {
  @Get()
  @UseGuards(AuthGuard)
  getMe(@Req() req: { user: AuthUser }) {
    return req.user;
  }
}