# NestJS Multi-Tenant RBAC Core

A production-ready **NestJS 11** boilerplate for building multi-tenant SaaS
back-ends. It ships with role-based access control (RBAC), JWT authentication
with server-side token revocation, Redis-backed rate limiting, and **logical
row-level tenant isolation** enforced by a global guard chain — so a tenant can
never read or mutate another tenant's data, even by tampering with the URL.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933.svg?logo=node.js&logoColor=white)](https://nodejs.org)
[![NestJS](https://img.shields.io/badge/NestJS-11-E0234E.svg?logo=nestjs&logoColor=white)](https://nestjs.com)

---

## Table of Contents

- [Features](#features)
- [Architecture](#architecture)
- [Multi-Tenancy & Row-Level Security](#multi-tenancy--row-level-security)
- [Role Matrix (RBAC)](#role-matrix-rbac)
- [Getting Started](#getting-started)

---

## Features

- **Multi-tenant by design.** A `Tenant` aggregate owns its `User` rows; the
  `tenantId` travels inside the signed JWT and is enforced on every request.
- **Logical row-level security.** The `TenantAccessGuard` blocks cross-tenant
  access via URL manipulation, and every service query is additionally scoped by
  `where: { tenantId }` (defence in depth).
- **RBAC with three roles** — `SUPERADMIN`, `TENANT_ADMIN`, `USER` — enforced by
  a declarative `@Roles()` decorator and a global `RolesGuard`.
- **JWT authentication with revocation.** Stateless access tokens carry a unique
  `jti`; logout blacklists that `jti` in Redis for the token's remaining
  lifetime, giving you real logout without a session store.
- **Redis-backed rate limiting.** A fixed-window limiter guards every route, with
  per-route overrides (e.g. a stricter limit on `POST /auth/login`).
- **Secure-by-default HTTP surface.** Global `JwtAuthGuard` (opt out with
  `@Public()`), `helmet` headers, and a strict `ValidationPipe`
  (`whitelist` + `forbidNonWhitelisted` + `transform`) that rejects unknown
  properties.
- **Validated configuration.** Environment variables are parsed and validated at
  bootstrap, so the process fails fast on a bad config instead of at runtime.
- **First-class DX.** Prisma ORM, Docker Compose for Postgres + Redis, an
  idempotent database seed, Swagger docs at `/docs`, TypeScript `strict` mode,
  and a zero-warning ESLint gate.

---

## Architecture

The application is a layered NestJS service. Every inbound HTTP request passes
through a global guard chain **in a fixed order** before it can reach a
controller. Each guard has a single responsibility, and the order matters:
cheap authentication runs first, tenant isolation runs after the principal is
known, and abuse protection runs last (but still fires on public routes).

```mermaid
flowchart TD
    A["HTTP request<br/>(Bearer token)"] --> B{{"JwtAuthGuard"}}
    B -- "@Public() route" --> C
    B -- "verify signature + expiry<br/>check jti not blacklisted<br/>populate request.user" --> C{{"RolesGuard"}}
    C -- "@Roles() satisfied<br/>or SUPERADMIN<br/>or no metadata" --> D{{"TenantAccessGuard"}}
    D -- "no :tenantId param<br/>or SUPERADMIN<br/>or param == user.tenantId" --> E{{"RateLimitGuard"}}
    E -- "under the window limit" --> F["Controller handler"]
    F --> G["Service layer<br/>Prisma query scoped by<br/>where: { tenantId }"]
    G --> H[("PostgreSQL")]

    B -- "missing / invalid / revoked token" --> X1["401 Unauthorized"]
    C -- "role not permitted" --> X2["403 Forbidden"]
    D -- "cross-tenant :tenantId" --> X3["403 Forbidden"]
    E -- "window limit exceeded" --> X4["429 Too Many Requests"]
```

**Guard chain (registered globally as `APP_GUARD`, executed top-to-bottom):**

1. **`JwtAuthGuard`** — authenticates the Bearer JWT (honours `@Public()`). The
   `JwtStrategy` verifies signature and expiry, then rejects the request if the
   token's `jti` is present in the Redis blacklist.
2. **`RolesGuard`** — authorizes by role using `@Roles()` metadata. Routes
   without metadata are role-agnostic; `SUPERADMIN` bypasses every role check.
3. **`TenantAccessGuard`** — logical row-level isolation. When a route carries a
   `:tenantId` parameter, a non-superadmin may only address their own tenant.
4. **`RateLimitGuard`** — fixed-window rate limiting per `(IP, method, path)`,
   backed by Redis `INCR` + `EXPIRE`. It runs on public routes too and
   **fails open** if Redis is unreachable.

### Technology stack

| Concern           | Choice                                                        |
| ----------------- | ------------------------------------------------------------- |
| Framework         | NestJS 11 (TypeScript, `strict: true`)                        |
| ORM / Database    | Prisma 6 / PostgreSQL 16                                       |
| Cache / limiter   | Redis 7 (via `ioredis`)                                       |
| Auth              | `@nestjs/passport` + `passport-jwt`, `bcrypt` (12 rounds)     |
| Validation        | `class-validator` / `class-transformer`                       |
| API docs          | `@nestjs/swagger` (served at `/docs` outside production)      |
| Hardening         | `helmet`, global `ValidationPipe`                             |
| Tests             | Jest + Supertest (`test:e2e`)                                 |

---

## Multi-Tenancy & Row-Level Security

This boilerplate uses a **shared-database, shared-schema** multi-tenancy model:
all tenants live in the same PostgreSQL database and tables, and every `User`
row carries a `tenantId` foreign key to its owning `Tenant`. Isolation is
enforced *logically*, in two independent layers.

### 1. The tenant identity lives in the JWT

When a user authenticates, the access token is signed with a payload that
includes the user's `tenantId` and `role`:

```ts
// src/auth/interfaces/jwt-payload.interface.ts
interface JwtPayload {
  sub: string;      // user id
  email: string;
  tenantId: string; // the caller's tenant — trusted, signed, tamper-evident
  role: Role;       // SUPERADMIN | TENANT_ADMIN | USER
  jti: string;      // unique token id, used for revocation
}
```

Because the payload is signed with `JWT_SECRET`, the client cannot alter its own
`tenantId` or `role` without invalidating the signature. After verification the
`JwtStrategy` attaches an `AuthenticatedUser` (`userId`, `email`, `tenantId`,
`role`, `jti`) to `request.user`.

### 2. The guard enforces the boundary — with a concrete example

Any route that carries a `:tenantId` path parameter is tenant-scoped. The
`TenantAccessGuard` compares the URL's `:tenantId` against the caller's JWT
`tenantId`:

```ts
// src/common/guards/tenant-access.guard.ts (essence)
if (!tenantIdParam) return true;                 // route is not tenant-scoped
if (user.role === Role.SUPERADMIN) return true;  // platform superuser
if (tenantIdParam !== user.tenantId) {
  throw new ForbiddenException('Access to this tenant is forbidden'); // 403
}
```

**Worked example.** Suppose Alice is a `TENANT_ADMIN` of Tenant A
(`tenantId = aaaa-...`) and Bob administers Tenant B (`tenantId = bbbb-...`):

| Request                                             | Caller | Outcome                              |
| --------------------------------------------------- | ------ | ------------------------------------ |
| `GET /tenants/aaaa-.../users`                       | Alice  | ✅ `200` — her own tenant            |
| `GET /tenants/bbbb-.../users`                       | Alice  | ⛔ `403 Forbidden` — cross-tenant     |
| `GET /tenants/bbbb-.../users`                       | Bob    | ✅ `200` — his own tenant            |
| `GET /tenants/aaaa-.../users`                       | a `SUPERADMIN` | ✅ `200` — may reach any tenant |

Alice swapping the `tenantId` in the URL to Tenant B's id gets an immediate
`403` — the token still says she belongs to Tenant A.

### 3. Defence in depth at the data layer

The guard is not the only line of defence. Every service method also filters by
tenant, and the `tenantId` always comes from the **route parameter**, never from
the request body:

```ts
// src/users/users.service.ts (essence)
this.prisma.user.findMany({ where: { tenantId }, select: USER_SELECT });
this.prisma.user.findFirst({ where: { id: userId, tenantId }, select: USER_SELECT });
```

Because `tenantId` is part of the `where` clause, a user id belonging to another
tenant resolves to **"not found" (404)** rather than leaking its existence — the
tenant boundary holds even if a transport-layer guard were ever bypassed. The
`CreateUserDto` deliberately has **no** `tenantId` field, so a caller can never
provision a user into a foreign tenant through the request body.

---

## Role Matrix (RBAC)

Three roles exist: `SUPERADMIN` (platform operator), `TENANT_ADMIN` (manages one
tenant) and `USER` (regular member). `SUPERADMIN` bypasses both the role check
and the tenant-isolation check. The matrix below reflects the actual controller
decorators and guards.

| Endpoint                                     | `SUPERADMIN` | `TENANT_ADMIN`            | `USER`                    |
| -------------------------------------------- | :----------: | :-----------------------: | :-----------------------: |
| `GET /health`                                | ✅ (public)  | ✅ (public)               | ✅ (public)               |
| `POST /auth/register`                        | ✅ (public)  | ✅ (public)               | ✅ (public)               |
| `POST /auth/login`                           | ✅ (public)  | ✅ (public)               | ✅ (public)               |
| `POST /auth/logout`                          | ✅           | ✅                        | ✅                        |
| `GET /auth/me`                               | ✅           | ✅                        | ✅                        |
| `GET /tenants`                               | ✅           | ⛔ 403                    | ⛔ 403                    |
| `POST /tenants`                              | ✅           | ⛔ 403                    | ⛔ 403                    |
| `GET /tenants/:tenantId`                     | ✅ any       | ✅ own tenant / ⛔ 403     | ✅ own tenant / ⛔ 403     |
| `GET /tenants/:tenantId/users`               | ✅ any       | ✅ own tenant             | ⛔ 403                    |
| `POST /tenants/:tenantId/users`              | ✅ any       | ✅ own tenant             | ⛔ 403                    |
| `GET /tenants/:tenantId/users/:userId`       | ✅ any       | ✅ own tenant             | ✅ own tenant / ⛔ 403     |
| `DELETE /tenants/:tenantId/users/:userId`    | ✅ any       | ✅ own tenant             | ⛔ 403                    |

> Legend: **✅ own tenant** means the role is permitted but the `TenantAccessGuard`
> restricts it to the caller's own `tenantId`; addressing another tenant yields
> `403`. A role that lacks the endpoint's `@Roles()` requirement gets `403` from
> the `RolesGuard` before tenant checks even run.

---

## Getting Started

### Prerequisites

- **Node.js ≥ 20** and npm
- **Docker** and Docker Compose (for PostgreSQL 16 and Redis 7)

### 1. Install dependencies

```bash
npm install
```

### 2. Start PostgreSQL and Redis

```bash
docker compose up -d
```

This launches `postgres:16-alpine` (port `5432`, database `rbac_core`,
user/password `postgres`/`postgres`) and `redis:7-alpine` (port `6379`), both
with health checks.

### 3. Configure the environment

```bash
cp .env.example .env
```

Adjust values as needed. For any non-local environment you **must** replace
`JWT_SECRET` with a strong random value of at least 32 characters (the config
validator rejects anything shorter at startup). See
[Environment Variables](#environment-variables).

### 4. Apply the schema and seed data

This repository ships the Prisma schema (`prisma/schema.prisma`) but does **not**
commit a `prisma/migrations/` history, so provision the database with
`prisma db push` (it creates the tables directly from the schema):

```bash
npm run db:generate  # generate the Prisma Client
npm run db:push      # prisma db push — sync the schema to the database
npm run db:seed      # idempotent seed (upsert-based)
```

> Once you start authoring versioned migrations, switch to
> `npm run db:migrate` (`prisma migrate dev`) locally and `npm run db:deploy`
> (`prisma migrate deploy`) in CI/production instead of `db:push`.

The seed provisions a `platform` tenant with one `SUPERADMIN`, plus `tenant-a`
and `tenant-b`, each with one `TENANT_ADMIN` and one `USER`. Every seeded
account shares the password **`Password123!`**:

| Email                       | Role           | Tenant     |
| --------------------------- | -------------- | ---------- |
| `superadmin@platform.test`  | `SUPERADMIN`   | `platform` |
| `admin@tenant-a.test`       | `TENANT_ADMIN` | `tenant-a` |
| `user@tenant-a.test`        | `USER`         | `tenant-a` |
| `admin@tenant-b.test`       | `TENANT_ADMIN` | `tenant-b` |
| `user@tenant-b.test`        | `USER`         | `tenant-b` |

### 5. Run the application

```bash
npm run start:dev
```

The API listens on `http://localhost:3000` (or your configured `PORT`).
Interactive Swagger documentation is available at
**`http://localhost:3000/docs`** whenever `NODE_ENV` is not `production`.

### Quick smoke test

```bash
# Health probe (no auth required)
curl http://localhost:3000/health
# -> {"status":"ok"}

# Log in as a seeded tenant admin
curl -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@tenant-a.test","password":"Password123!"}'
# -> {"accessToken":"eyJhbGci..."}

# Call an authenticated endpoint
curl http://localhost:3000/auth/me \
  -H 'Authorization: Bearer <accessToken>'
```
