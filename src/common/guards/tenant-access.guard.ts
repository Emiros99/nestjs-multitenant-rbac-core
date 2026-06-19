import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';

/**
 * Logical row-level security guard for tenant isolation.
 *
 * Any route that carries a `:tenantId` path parameter is scoped to a single
 * tenant. This guard enforces that a non-superadmin caller can only address
 * their own tenant, preventing cross-tenant access via URL manipulation.
 *
 * Semantics:
 * - No `:tenantId` param on the route     -> not tenant-scoped; access is granted.
 * - No authenticated user (public route)  -> nothing to enforce; access is granted.
 * - User has role `SUPERADMIN`            -> may address any tenant.
 * - `params.tenantId === user.tenantId`   -> access is granted.
 * - Otherwise                             -> {@link ForbiddenException} (403).
 *
 * This guard is defence-in-depth: services must additionally scope every query
 * with `where: { tenantId }`. It runs after authentication and role checks in
 * the global guard chain.
 */
@Injectable()
export class TenantAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser; params: Record<string, string> }>();

    const tenantIdParam = request.params?.tenantId;

    // Route is not tenant-scoped: there is nothing to isolate.
    if (!tenantIdParam) {
      return true;
    }

    const user = request.user;

    // Public/anonymous route: authentication guards are responsible elsewhere.
    if (!user) {
      return true;
    }

    // The platform superuser may reach any tenant.
    if (user.role === Role.SUPERADMIN) {
      return true;
    }

    if (tenantIdParam !== user.tenantId) {
      throw new ForbiddenException('Access to this tenant is forbidden');
    }

    return true;
  }
}
