import { Global, Module } from '@nestjs/common';
import { RateLimitGuard } from './guards/rate-limit.guard';
import { RedisService } from './redis.service';
import { TokenBlacklistService } from './token-blacklist.service';

/**
 * Global Redis module.
 *
 * Owns the single shared ioredis connection (RedisService) and the two
 * higher-level features built on top of it: the JWT token blacklist and the
 * fixed-window rate-limit guard.
 *
 * Marked @Global so RedisService and TokenBlacklistService can be injected
 * anywhere (notably the auth layer) without re-importing this module. The
 * RateLimitGuard is also provided/exported here so the root module can register
 * it in the global guard chain (APP_GUARD) with its dependencies resolvable.
 *
 * NOTE for the integrator: this module intentionally does NOT self-register the
 * guard via APP_GUARD — that wiring lives in app.module.ts alongside the rest
 * of the guard ordering (JwtAuthGuard -> RolesGuard -> TenantAccessGuard ->
 * RateLimitGuard). Add `RedisModule` to the AppModule imports so these
 * providers are available application-wide.
 */
@Global()
@Module({
  providers: [RedisService, TokenBlacklistService, RateLimitGuard],
  exports: [RedisService, TokenBlacklistService, RateLimitGuard],
})
export class RedisModule {}
