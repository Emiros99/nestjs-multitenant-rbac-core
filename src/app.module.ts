import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { TenantAccessGuard } from './common/guards/tenant-access.guard';
import { validate } from './config/env.validation';
import { PrismaModule } from './prisma/prisma.module';
import { RateLimitGuard } from './redis/guards/rate-limit.guard';
import { RedisModule } from './redis/redis.module';
import { TenantsModule } from './tenants/tenants.module';
import { UsersModule } from './users/users.module';

/**
 * Root application module.
 *
 * Wires together the global infrastructure (validated configuration, Prisma and
 * Redis) with the feature modules (Auth, Tenants, Users) and installs the global
 * guard chain that enforces the application's security posture on every route.
 *
 * The guard order is significant and runs top-to-bottom:
 *   1. {@link JwtAuthGuard}      — authenticate the request (honours `@Public()`).
 *   2. {@link RolesGuard}        — authorize by role (honours `@Roles()`).
 *   3. {@link TenantAccessGuard} — logical row-level tenant isolation on `:tenantId`.
 *   4. {@link RateLimitGuard}    — fixed-window abuse protection (runs on public routes too).
 *
 * Guards registered via `APP_GUARD` execute in registration order, so the array
 * below reflects the contracted chain exactly.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate,
    }),
    PrismaModule,
    RedisModule,
    AuthModule,
    TenantsModule,
    UsersModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: TenantAccessGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
})
export class AppModule {}
