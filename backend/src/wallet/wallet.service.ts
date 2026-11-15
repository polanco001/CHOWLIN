import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { TransferDto } from './wallet.dto';

@Injectable()
export class WalletService {
  constructor(private readonly supabase: SupabaseService) {}

  async getWallet(userId: string) {
    const { data, error } = await this.supabase.admin
      .from('wallets')
      .select('balance_kobo')
      .eq('user_id', userId)
      .single();

    if (error || !data) {
      throw new InternalServerErrorException('Could not load wallet');
    }
    return { success: true, data: { balance_kobo: data.balance_kobo } };
  }

  async getTransactions(userId: string) {
    const { data, error } = await this.supabase.admin
      .from('wallet_transactions')
      .select(
        'id, type, amount_kobo, balance_after_kobo, reference, order_id, counterparty_id, note, created_at',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      throw new InternalServerErrorException('Could not load transactions');
    }
    return { success: true, data: { transactions: data ?? [] } };
  }

  async transfer(userId: string, dto: TransferDto) {
    const cleanUsername = dto.username.trim().toLowerCase();

    const { data: recipient, error: userError } = await this.supabase.admin
      .from('profiles')
      .select('id, full_name, username, status')
      .eq('username', cleanUsername)
      .maybeSingle();

    if (userError) {
      throw new InternalServerErrorException('Could not look up recipient');
    }
    if (!recipient) {
      // Same message whether "no such user" or "suspended" — don't leak.
      throw new NotFoundException('Recipient not found');
    }
    if (recipient.status !== 'active') {
      throw new NotFoundException('Recipient not found');
    }
    if (recipient.id === userId) {
      throw new BadRequestException('You cannot transfer to yourself');
    }

    // Idempotent reference derived from the client-supplied key.
    const reference = `TRF_${dto.idempotencyKey}`;

    const { error } = await this.supabase.admin.rpc('wallet_transfer', {
      p_from: userId,
      p_to: recipient.id,
      p_amount_kobo: dto.amountKobo,
      p_reference: reference,
      p_note: `Transfer to @${cleanUsername}`,
    });

    if (error) {
      if (error.code === 'P0001') throw new BadRequestException(error.message);
      if (error.code === '23505') {
        // Reference already used. Reuse of idempotency key with same payload is
        // safe; different payload is an error.
        throw new ConflictException('This transfer has already been processed');
      }
      throw new InternalServerErrorException('Transfer could not be completed');
    }

    return {
      success: true,
      message: `Sent ₦${(dto.amountKobo / 100).toLocaleString('en-NG')} to @${cleanUsername}`,
      data: { reference },
    };
  }
}