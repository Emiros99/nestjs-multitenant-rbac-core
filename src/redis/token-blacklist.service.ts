import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

/**
 * Redis-backed JWT denylist keyed by token id (jti).
 *
 * On logout the token's jti is stored with a TTL equal to the token's own
 * remaining lifetime, so the entry self-expires exactly when the token would
 * have become invalid anyway — the denylist never grows unbounded. The JWT
 * strategy consults isBlacklisted() on every authenticated request, turning a
 * stateless access token into one that can be revoked before it expires.
 */
@Injectable()
export class TokenBlacklistService {
  /** Namespace prefix so blacklist keys never collide with other Redis data. */
  private static readonly KEY_PREFIX = 'jwt:blacklist:';

  constructor(private readonly redisService: RedisService) {}

  /**
   * Revoke a token by its jti until `ttlSeconds` have elapsed.
   *
   * `ttlSeconds` should be the number of seconds the token has left before its
   * natural expiry. A non-positive TTL means the token is already expired, so
   * there is nothing to store.
   */
  async blacklist(jti: string, ttlSeconds: number): Promise<void> {
    if (ttlSeconds <= 0) {
      return;
    }
    await this.redisService.set(this.buildKey(jti), '1', ttlSeconds);
  }

  /**
   * Return true when the given jti has been revoked and not yet expired.
   */
  async isBlacklisted(jti: string): Promise<boolean> {
    const value = await this.redisService.get(this.buildKey(jti));
    return value !== null;
  }

  private buildKey(jti: string): string {
    return `${TokenBlacklistService.KEY_PREFIX}${jti}`;
  }
}
