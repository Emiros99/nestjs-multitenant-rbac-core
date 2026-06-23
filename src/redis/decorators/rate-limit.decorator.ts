import { SetMetadata } from '@nestjs/common';

/**
 * Metadata key under which per-route rate-limit overrides are stored.
 */
export const RATE_LIMIT_KEY = 'rate_limit_options';

/**
 * Per-route rate-limit configuration read by {@link RateLimitGuard}.
 */
export interface RateLimitOptions {
  /** Maximum number of requests permitted within the window. */
  limit: number;
  /** Fixed-window length in seconds. */
  ttlSeconds: number;
}

/**
 * Override the global rate-limit defaults for a single controller or handler.
 *
 * When absent, {@link RateLimitGuard} falls back to the application-wide
 * RATE_LIMIT_MAX / RATE_LIMIT_TTL_SECONDS values. Handler-level metadata takes
 * precedence over controller-level metadata (standard Nest reflector merge).
 *
 * @example
 * // Tighten the login route to 5 attempts per minute.
 * @RateLimit({ limit: 5, ttlSeconds: 60 })
 * @Post('login')
 * login() { ... }
 */
export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);
