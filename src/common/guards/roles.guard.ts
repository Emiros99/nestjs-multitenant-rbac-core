import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Role-based authorization guard.
 *
 * Reads the roles declared via {@link Roles} on the handler and/or controller
 * class and compares them against the authenticated user's role.
 *
 * Semantics:
 * - No `@Roles` metadata present  -> the route is role-agnostic; access is granted.
 * - User has role `SUPERADMIN`    -> access is always granted (platform superuser).
 * - Otherwise                     -> access is granted only if the user's role
 *   is contained in the required set.
 *
 * This guard assumes authentication has already run (via the global
 * `JwtAuthGuard`) and populated `request.user`. If no user is present on a
 * role-protected route, access is denied.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No role restriction declared: any authenticated request may proceed.
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user) {
      return false;
    }

    // The platform superuser bypasses every role restriction.
    if (user.role === Role.SUPERADMIN) {
      return true;
    }

    return requiredRoles.includes(user.role);
  }
}
