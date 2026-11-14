import { SetMetadata } from '@nestjs/common';

export type UserRole = 'customer' | 'vendor' | 'rider' | 'admin';

export const ROLES_KEY = 'roles';

// Use on a route to limit it to certain roles, e.g. @Roles('admin')
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);