import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { TransferDto } from './wallet.dto';
import { WalletService } from './wallet.service';

@Controller('wallet')
@UseGuards(AuthGuard)
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Get()
  @Roles('customer', 'vendor', 'rider')
  getWallet(@Req() req: { user: AuthUser }) {
    return this.walletService.getWallet(req.user.id);
  }

  @Get('transactions')
  @Roles('customer', 'vendor', 'rider')
  getTransactions(@Req() req: { user: AuthUser }) {
    return this.walletService.getTransactions(req.user.id);
  }

  @Post('transfer')
  @Roles('customer')
  transfer(@Req() req: { user: AuthUser }, @Body() dto: TransferDto) {
    return this.walletService.transfer(req.user.id, dto);
  }
}