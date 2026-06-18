import { SetMetadata } from '@nestjs/common';
import type { CustomDecorator } from '@nestjs/common';
import { Role } from '@prisma/client';

/**
 * Metadata key under which the set of allowed roles is stored. The global
 * {@link RolesGuard} reads this key to authorize the current request.
 */
export const ROLES_KEY = 'roles';

/**
 * Restricts a route handler (or an entire controller) to the given set of
 * roles.
 *
 * The accompanying {@link RolesGuard} grants access when the authenticated
 * user's role is included in `roles`. `SUPERADMIN` is always permitted, and a
 * handler with no `@Roles` metadata is treated as role-agnostic (any
 * authenticated user may proceed).
 *
 * @param roles - One or more roles allowed to access the decorated target.
 *
 * @example
 * ```ts
 * @Roles(Role.TENANT_ADMIN)
 * @Get()
 * findAll() { ... }
 * ```
 */
export const Roles = (...roles: Role[]): CustomDecorator => SetMetadata(ROLES_KEY, roles);
