import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

// Marks a route or controller as open to everyone. All other routes require login.
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);