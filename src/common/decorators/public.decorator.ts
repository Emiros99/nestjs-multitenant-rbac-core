import { SetMetadata } from '@nestjs/common';
import type { CustomDecorator } from '@nestjs/common';

/**
 * Metadata key under which the "public" flag is stored. The global
 * {@link JwtAuthGuard} reads this key to decide whether a route may be reached
 * without a valid access token.
 */
export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marks a route handler (or an entire controller) as publicly accessible,
 * bypassing JWT authentication.
 *
 * Because authentication is enforced globally through an `APP_GUARD`, this
 * decorator is the explicit, auditable opt-out for endpoints that must remain
 * reachable by anonymous clients (health probes, login, registration).
 *
 * @example
 * ```ts
 * @Public()
 * @Get('health')
 * healthCheck() {
 *   return { status: 'ok' };
 * }
 * ```
 */
export const Public = (): CustomDecorator => SetMetadata(IS_PUBLIC_KEY, true);
