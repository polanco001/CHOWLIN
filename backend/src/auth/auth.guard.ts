import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SupabaseService } from '../supabase/supabase.service';
import { IS_PUBLIC_KEY } from './public.decorator';
import { ROLES_KEY, UserRole } from './roles.decorator';

export interface AuthUser {
  id: string;
  email: string | null;
  role: UserRole;
  status: string;
  full_name: string;
  username: string;
  phone: string | null;
  avatar_url: string | null;
  default_zone_id: string | null;
  created_at: string;
  email_verified: boolean;
}

const ACCOUNT_ACTIVE = 'active';

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers['authorization'];

    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing access token');
    }

    const token = header.slice(7).trim();
    if (!token) throw new UnauthorizedException('Missing access token');

    // 1. Supabase validates signature, expiry, and revocation.
    const { data, error } = await this.supabase.admin.auth.getUser(token);
    if (error || !data.user) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    // 2. Email verification. Google users are pre-verified.
    const provider = data.user.app_metadata?.provider;
    const emailVerified =
      provider === 'google' || Boolean(data.user.email_confirmed_at);
    if (!emailVerified) {
      throw new UnauthorizedException('Email not verified');
    }

    // 3. Role and status ALWAYS from the database, never from the client.
    const { data: profile, error: profileError } = await this.supabase.admin
      .from('profiles')
      .select(
        'role, status, full_name, username, phone, avatar_url, default_zone_id, created_at',
      )
      .eq('id', data.user.id)
      .single();

    if (profileError || !profile) {
      this.logger.error(
        `Profile lookup failed for ${data.user.id}: ${profileError?.code ?? 'no-row'}`,
      );
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (profile.status !== ACCOUNT_ACTIVE) {
      throw new ForbiddenException('Account is not active');
    }

    request.user = {
      id: data.user.id,
      email: data.user.email ?? null,
      role: profile.role as UserRole,
      status: profile.status,
      full_name: profile.full_name ?? '',
      username: profile.username ?? '',
      phone: profile.phone,
      avatar_url: profile.avatar_url,
      default_zone_id: profile.default_zone_id,
      created_at: profile.created_at,
      email_verified: emailVerified,
    } satisfies AuthUser;

    // 4. Role gate
    const allowed = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (allowed && allowed.length > 0 && !allowed.includes(request.user.role)) {
      throw new ForbiddenException('You do not have access to this action');
    }

    return true;
  }
}