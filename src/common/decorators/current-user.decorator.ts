import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';

/**
 * Parameter decorator that extracts the {@link AuthenticatedUser} attached to
 * the request by the JWT strategy / guard.
 *
 * On authenticated routes the value is always present. On routes reachable
 * anonymously (see {@link Public}) it may be `undefined`, so callers on such
 * routes must account for that.
 *
 * @example
 * ```ts
 * @Get('me')
 * me(@CurrentUser() user: AuthenticatedUser) {
 *   return user;
 * }
 * ```
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser | undefined => {
    const request = ctx.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    return request.user;
  },
);
