import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Thin, strongly-typed wrapper around a single shared ioredis client.
 *
 * The raw client is kept private on purpose: callers interact only with the
 * narrow set of typed methods exposed here (get/set/del/incr/expire/ttl). This
 * keeps the rest of the codebase decoupled from ioredis specifics and makes it
 * trivial to reason about (and, if ever needed, replace) the Redis surface.
 *
 * Connection lifecycle is tied to the Nest application lifecycle: the client
 * connects eagerly at construction time (lazyConnect is intentionally NOT set)
 * and is quit gracefully on shutdown so no sockets are leaked between restarts.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.getOrThrow<string>('REDIS_HOST');
    const port = this.configService.getOrThrow<number>('REDIS_PORT');

    this.client = new Redis({
      host,
      port,
      // Connect eagerly (no lazyConnect) so a broken Redis surfaces at startup
      // rather than on the first request. Retries use a bounded exponential
      // backoff capped at 2s to avoid hot-looping against a downed server.
      lazyConnect: false,
      maxRetriesPerRequest: 3,
      retryStrategy: (times: number): number => Math.min(times * 200, 2000),
    });

    this.client.on('error', (error: Error) => {
      // Do not throw here: a transient connection error must not crash the
      // process. Individual operations surface failures to their callers.
      this.logger.error(`Redis client error: ${error.message}`);
    });

    this.client.on('connect', () => {
      this.logger.log(`Connected to Redis at ${host}:${port}`);
    });
  }

  /**
   * Gracefully close the connection so in-flight commands drain before the
   * socket is torn down. Falls back to a hard disconnect if quit() rejects.
   */
  async onModuleDestroy(): Promise<void> {
    try {
      await this.client.quit();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Error during Redis quit(), forcing disconnect: ${message}`);
      this.client.disconnect();
    }
  }

  /**
   * Return the value stored at `key`, or null when the key does not exist.
   */
  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  /**
   * Store `value` at `key`. When `ttlSeconds` is provided the key is written
   * with an expiry (SET key value EX ttl) as a single atomic command.
   */
  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds !== undefined) {
      await this.client.set(key, value, 'EX', ttlSeconds);
    } else {
      await this.client.set(key, value);
    }
  }

  /**
   * Delete `key`. Returns the number of keys that were removed (0 or 1).
   */
  async del(key: string): Promise<number> {
    return this.client.del(key);
  }

  /**
   * Atomically increment the integer value stored at `key`, creating it at 0
   * first when it does not yet exist. Returns the post-increment value.
   */
  async incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  /**
   * Set a TTL (in seconds) on an existing key. Returns true when the timeout
   * was set, false when the key does not exist.
   */
  async expire(key: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.client.expire(key, ttlSeconds);
    return result === 1;
  }

  /**
   * Return the remaining TTL of `key` in seconds. Mirrors the raw Redis
   * semantics: -2 when the key does not exist, -1 when it has no expiry.
   */
  async ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }
}
