import type { Server } from 'node:http';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import Redis from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module';

/**
 * End-to-end test suite for the multi-tenant RBAC boilerplate.
 *
 * These tests boot the entire Nest application (the real guard chain, Prisma and
 * Redis) and exercise it over HTTP with supertest. The database and Redis are
 * seeded/cleaned directly from the test so the scenarios are deterministic and
 * self-contained.
 *
 * Infrastructure expectations (see the accompanying .env / docker-compose):
 * - A reachable PostgreSQL instance pointed at by DATABASE_URL.
 * - A reachable Redis instance pointed at by REDIS_HOST / REDIS_PORT.
 */

const SEED_PASSWORD = 'Password123!';
const WRONG_PASSWORD = 'WrongPassword123!';
const BCRYPT_ROUNDS = 12;

/** Emails of the fixture accounts created in {@link seedDatabase}. */
const EMAILS = {
  superadmin: 'superadmin@platform.e2e.test',
  adminA: 'admin@tenant-a.e2e.test',
  userA: 'user@tenant-a.e2e.test',
  adminB: 'admin@tenant-b.e2e.test',
  userB: 'user@tenant-b.e2e.test',
} as const;

interface SeededIds {
  platformTenantId: string;
  tenantAId: string;
  tenantBId: string;
}

/**
 * Minimal, dependency-free JWT payload decoder.
 *
 * The contract requires decoding (NOT verifying) the token in the test, so we
 * simply base64url-decode the middle segment. This deliberately performs no
 * signature or expiry check.
 */
function decodeJwtPayload(token: string): Record<string, unknown> {
  const segments = token.split('.');
  const [, payloadSegment] = segments;
  if (segments.length !== 3 || payloadSegment === undefined) {
    throw new Error(`Malformed JWT: expected 3 segments, got ${segments.length}`);
  }
  const json = Buffer.from(payloadSegment, 'base64url').toString('utf8');
  return JSON.parse(json) as Record<string, unknown>;
}

describe('AppModule (e2e)', () => {
  let app: INestApplication;
  let httpServer: Server;
  let prisma: PrismaClient;
  let redis: Redis;
  let ids: SeededIds;

  /**
   * Wipe every jti-blacklist and rate-limit key so a test that depends on a
   * clean rate-limit window (or a non-revoked token) is not affected by keys
   * left behind by earlier tests. The e2e Redis instance is dedicated to this
   * suite, so a targeted delete of the two namespaces is safe.
   */
  async function resetRedisState(): Promise<void> {
    const patterns = ['rate-limit:*', 'jwt:blacklist:*'];
    for (const pattern of patterns) {
      const keys = await redis.keys(pattern);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    }
  }

  /**
   * Deletes and recreates the two test tenants and their users. Users are
   * removed first (FK), tenants second. Everything is scoped to the e2e email
   * addresses / slugs so it never touches unrelated data.
   */
  async function seedDatabase(): Promise<SeededIds> {
    const passwordHash = await bcrypt.hash(SEED_PASSWORD, BCRYPT_ROUNDS);

    // Clean slate for the fixtures owned by this suite. Tenants cascade to
    // their users on delete, so removing the tenants is sufficient.
    await prisma.user.deleteMany({
      where: { email: { in: Object.values(EMAILS) } },
    });
    await prisma.tenant.deleteMany({
      where: { slug: { in: ['platform-e2e', 'tenant-a-e2e', 'tenant-b-e2e'] } },
    });

    const platform = await prisma.tenant.create({
      data: {
        slug: 'platform-e2e',
        name: 'Platform E2E',
        users: {
          create: [{ email: EMAILS.superadmin, passwordHash, role: Role.SUPERADMIN }],
        },
      },
    });

    const tenantA = await prisma.tenant.create({
      data: {
        slug: 'tenant-a-e2e',
        name: 'Tenant A E2E',
        users: {
          create: [
            { email: EMAILS.adminA, passwordHash, role: Role.TENANT_ADMIN },
            { email: EMAILS.userA, passwordHash, role: Role.USER },
          ],
        },
      },
    });

    const tenantB = await prisma.tenant.create({
      data: {
        slug: 'tenant-b-e2e',
        name: 'Tenant B E2E',
        users: {
          create: [
            { email: EMAILS.adminB, passwordHash, role: Role.TENANT_ADMIN },
            { email: EMAILS.userB, passwordHash, role: Role.USER },
          ],
        },
      },
    });

    return {
      platformTenantId: platform.id,
      tenantAId: tenantA.id,
      tenantBId: tenantB.id,
    };
  }

  /**
   * Log in with the given credentials and return the access token. Rate-limit
   * state is reset first so the shared per-route login counter never causes a
   * login that is supposed to succeed to be throttled.
   */
  async function login(email: string, password: string = SEED_PASSWORD): Promise<string> {
    await resetRedisState();
    const response = await request(httpServer)
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return (response.body as { accessToken: string }).accessToken;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Mirror the production bootstrap so DTO validation behaves identically.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );

    await app.init();

    // Cache the underlying HTTP server once, typed, so supertest calls stay
    // free of `any` (the ValidationPipe/guard chain is already wired by init()).
    httpServer = app.getHttpServer() as Server;

    // Independent Prisma / Redis clients for seeding and assertions, pointed at
    // the same infrastructure the app uses (via the validated env vars).
    prisma = new PrismaClient();
    await prisma.$connect();

    const redisHost = process.env.REDIS_HOST ?? 'localhost';
    const redisPort = Number.parseInt(process.env.REDIS_PORT ?? '6379', 10);
    redis = new Redis({ host: redisHost, port: redisPort, maxRetriesPerRequest: 3 });

    ids = await seedDatabase();
    await resetRedisState();
  });

  afterAll(async () => {
    // Best-effort cleanup of the fixtures this suite created.
    if (prisma) {
      await prisma.user.deleteMany({
        where: { email: { in: Object.values(EMAILS) } },
      });
      await prisma.tenant.deleteMany({
        where: { slug: { in: ['platform-e2e', 'tenant-a-e2e', 'tenant-b-e2e'] } },
      });
      await prisma.$disconnect();
    }
    if (redis) {
      await resetRedisState();
      redis.disconnect();
    }
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    // Every test starts from a clean rate-limit / blacklist state so tests are
    // order-independent and the shared login counter never bleeds across them.
    await resetRedisState();
  });

  describe('health', () => {
    it('GET /health is public and returns { status: "ok" }', async () => {
      const response = await request(httpServer).get('/health').expect(200);
      expect(response.body).toEqual({ status: 'ok' });
    });
  });

  describe('(a) POST /auth/login with valid credentials', () => {
    it('returns 200 with an accessToken', async () => {
      const response = await request(httpServer)
        .post('/auth/login')
        .send({ email: EMAILS.adminA, password: SEED_PASSWORD })
        .expect(200);

      expect(response.body).toHaveProperty('accessToken');
      expect(typeof (response.body as { accessToken: string }).accessToken).toBe('string');
    });
  });

  describe('(b) POST /auth/login with a wrong password', () => {
    it('returns 401', async () => {
      await request(httpServer)
        .post('/auth/login')
        .send({ email: EMAILS.adminA, password: WRONG_PASSWORD })
        .expect(401);
    });
  });

  describe('(c) issued JWT payload', () => {
    it('decodes to include sub, email, tenantId, role and jti', async () => {
      const token = await login(EMAILS.adminA);
      const payload = decodeJwtPayload(token);

      expect(payload).toEqual(
        expect.objectContaining({
          sub: expect.any(String) as string,
          email: EMAILS.adminA,
          tenantId: ids.tenantAId,
          role: Role.TENANT_ADMIN,
          jti: expect.any(String) as string,
        }),
      );
    });
  });

  describe('(d) protected endpoint authentication', () => {
    it('returns 401 without a token', async () => {
      await request(httpServer).get('/auth/me').expect(401);
    });

    it('returns 401 with an invalid token', async () => {
      await request(httpServer)
        .get('/auth/me')
        .set('Authorization', 'Bearer not.a.valid.token')
        .expect(401);
    });
  });

  describe('(e) RBAC on GET /tenants/:tenantId/users', () => {
    it('forbids a plain USER from listing their own tenant users (403)', async () => {
      const token = await login(EMAILS.userA);
      await request(httpServer)
        .get(`/tenants/${ids.tenantAId}/users`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('allows a TENANT_ADMIN to list their own tenant users (200)', async () => {
      const token = await login(EMAILS.adminA);
      const response = await request(httpServer)
        .get(`/tenants/${ids.tenantAId}/users`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      const users = response.body as Array<{ tenantId: string; passwordHash?: string }>;
      expect(Array.isArray(users)).toBe(true);
      expect(users.length).toBeGreaterThanOrEqual(2);
      // Every returned user belongs to tenant A and never leaks the hash.
      for (const user of users) {
        expect(user.tenantId).toBe(ids.tenantAId);
        expect(user).not.toHaveProperty('passwordHash');
      }
    });
  });

  describe('(f) tenant isolation (logical row-level security)', () => {
    it('forbids tenant-a admin from reading tenant-b users (403)', async () => {
      const token = await login(EMAILS.adminA);
      await request(httpServer)
        .get(`/tenants/${ids.tenantBId}/users`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('forbids tenant-b admin from reading tenant-a users (403)', async () => {
      const token = await login(EMAILS.adminB);
      await request(httpServer)
        .get(`/tenants/${ids.tenantAId}/users`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('forbids tenant-a admin from reading the tenant-b record (403)', async () => {
      const token = await login(EMAILS.adminA);
      await request(httpServer)
        .get(`/tenants/${ids.tenantBId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });
  });

  describe('(g) SUPERADMIN cross-tenant access', () => {
    it('can list any tenant users (200)', async () => {
      const token = await login(EMAILS.superadmin);
      await request(httpServer)
        .get(`/tenants/${ids.tenantAId}/users`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });

    it('can list all tenants via GET /tenants (200)', async () => {
      const token = await login(EMAILS.superadmin);
      const response = await request(httpServer)
        .get('/tenants')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      const tenants = response.body as Array<{ id: string }>;
      const tenantIds = tenants.map((t) => t.id);
      expect(tenantIds).toEqual(expect.arrayContaining([ids.tenantAId, ids.tenantBId]));
    });
  });

  describe('(h) logout flow (Redis blacklist)', () => {
    it('revokes the token so a subsequent GET /auth/me returns 401', async () => {
      const token = await login(EMAILS.adminA);

      // The token works before logout.
      await request(httpServer).get('/auth/me').set('Authorization', `Bearer ${token}`).expect(200);

      // Logout blacklists the jti.
      await request(httpServer)
        .post('/auth/logout')
        .set('Authorization', `Bearer ${token}`)
        .expect(204);

      // The very same token is now rejected.
      await request(httpServer).get('/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    });
  });

  describe('(i) rate limiting on POST /auth/login', () => {
    it('returns 429 once the per-window login limit is exceeded', async () => {
      // Start from a clean window; the login route allows 5 requests/window.
      await resetRedisState();

      const attempts = 12;
      const statuses: number[] = [];
      // Sequential (runInBand) so the fixed-window counter increments
      // deterministically rather than racing.
      for (let i = 0; i < attempts; i += 1) {
        const response = await request(httpServer)
          .post('/auth/login')
          .send({ email: EMAILS.adminA, password: WRONG_PASSWORD });
        statuses.push(response.status);
      }

      expect(statuses).toContain(429);
      // The first request in the fresh window must not be a 429.
      expect(statuses[0]).not.toBe(429);
    });
  });

  describe('(j) tenant creation authorization', () => {
    it('forbids a TENANT_ADMIN from creating a tenant (403)', async () => {
      const token = await login(EMAILS.adminA);
      await request(httpServer)
        .post('/tenants')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Rejected Tenant', slug: 'rejected-tenant-e2e' })
        .expect(403);
    });

    it('allows a SUPERADMIN to create a tenant (201)', async () => {
      const token = await login(EMAILS.superadmin);
      const slug = `created-by-superadmin-e2e-${Date.now()}`;
      const response = await request(httpServer)
        .post('/tenants')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Created By Superadmin', slug })
        .expect(201);

      const created = response.body as { id: string; slug: string };
      expect(created.slug).toBe(slug);

      // Clean up the tenant this test created so the suite stays idempotent.
      await prisma.tenant.delete({ where: { id: created.id } });
    });
  });
});
