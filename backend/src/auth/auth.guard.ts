import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SupabaseService } from '../supabase/supabase.service';
import { ROLES_KEY, UserRole } from './roles.decorator';

export interface AuthUser {
  id: string;
  email: string | null;
  role: UserRole;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers['authorization'];

    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing access token');
    }

    const token = header.slice(7).trim();

    // Supabase confirms the token is genuine and not expired.
    const { data, error } = await this.supabase.admin.auth.getUser(token);
    if (error || !data.user) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    // The role always comes from our database, never from the app.
    const { data: profile, error: profileError } = await this.supabase.admin
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .single();

    if (profileError || !profile) {
      throw new UnauthorizedException('Profile not found');
    }

    const user: AuthUser = {
      id: data.user.id,
      email: data.user.email ?? null,
      role: profile.role as UserRole,
    };
    request.user = user;

    const allowed = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (allowed && allowed.length > 0 && !allowed.includes(user.role)) {
      throw new ForbiddenException('You do not have access to this action');
    }

    return true;
  }
}