import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RATE_LIMIT_KEY, RateLimitOptions } from '../decorators/rate-limit.decorator';
import { RedisService } from '../redis.service';

/**
 * Fixed-window rate limiter backed by Redis.
 *
 * For each distinct (client IP, HTTP method, route path) tuple a counter is
 * kept under a key of the form:
 *
 *   rate-limit:<ip>:<method>:<path>
 *
 * The counter is INCR'd on every request; on the first hit of a new window an
 * EXPIRE is set so the whole window rolls over after `ttlSeconds`. Once the
 * counter exceeds `limit`, requests are rejected with HTTP 429 until the key
 * expires.
 *
 * Design notes:
 * - This guard is intentionally independent of authentication. It runs on
 *   public routes too, because abuse protection must not depend on a valid
 *   token. It is placed last in the global guard chain so cheaper auth checks
 *   short-circuit first, yet it still fires for @Public() endpoints.
 * - Limits are configurable per route via the {@link RateLimit} decorator and
 *   otherwise fall back to the RATE_LIMIT_MAX / RATE_LIMIT_TTL_SECONDS env
 *   values.
 * - Fail-open: if Redis is unreachable, the guard logs a warning and allows
 *   the request through rather than turning a cache outage into a full outage.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);
  private readonly defaultLimit: number;
  private readonly defaultTtlSeconds: number;

  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly reflector: Reflector,
  ) {
    this.defaultLimit = this.configService.getOrThrow<number>('RATE_LIMIT_MAX');
    this.defaultTtlSeconds = this.configService.getOrThrow<number>('RATE_LIMIT_TTL_SECONDS');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Only HTTP requests are rate limited. Non-HTTP contexts (e.g. future
    // microservice or websocket transports) are allowed through untouched.
    if (context.getType() !== 'http') {
      return true;
    }

    const { limit, ttlSeconds } = this.resolveOptions(context);
    const request = context.switchToHttp().getRequest<Request>();
    const key = this.buildKey(request);

    try {
      const current = await this.redisService.incr(key);

      // Set the window expiry exactly once, on the transition from 0 -> 1.
      // Doing it only for the first hit keeps the window fixed rather than
      // sliding it forward on every request.
      if (current === 1) {
        await this.redisService.expire(key, ttlSeconds);
      }

      if (current > limit) {
        throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
      }

      return true;
    } catch (error) {
      // A deliberate 429 must propagate; only infrastructure failures fail open.
      if (error instanceof HttpException) {
        throw error;
      }

      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Rate limiting unavailable (Redis error), allowing request through: ${message}`,
      );
      return true;
    }
  }

  /**
   * Resolve the effective limit/window for this handler, preferring a
   * @RateLimit() override (handler over controller) and falling back to the
   * env-configured defaults.
   */
  private resolveOptions(context: ExecutionContext): RateLimitOptions {
    const override = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    return override ?? { limit: this.defaultLimit, ttlSeconds: this.defaultTtlSeconds };
  }

  /**
   * Build the per-client counter key from IP, method and route path.
   *
   * The route path (not the full URL) is used so query strings do not fragment
   * the counter into many buckets. `request.ip` honours Express `trust proxy`
   * when configured; it falls back to a stable literal when unavailable so a
   * missing IP never produces an `undefined` key segment.
   */
  private buildKey(request: Request): string {
    const ip = request.ip ?? 'unknown';
    const method = request.method;
    const path = this.extractPath(request);
    return `rate-limit:${ip}:${method}:${path}`;
  }

  /**
   * Extract the pathname portion of the request URL, stripping any query
   * string. `request.path` is preferred; `originalUrl`/`url` are used as
   * fallbacks for robustness across Express versions and sub-app mounts.
   */
  private extractPath(request: Request): string {
    const raw = request.path || request.originalUrl || request.url || '';
    const queryIndex = raw.indexOf('?');
    return queryIndex === -1 ? raw : raw.slice(0, queryIndex);
  }
}
