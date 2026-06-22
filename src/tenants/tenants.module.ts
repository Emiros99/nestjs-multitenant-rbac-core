import { Module } from '@nestjs/common';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

/**
 * Tenants feature module.
 *
 * Bundles the tenant controller and service. `PrismaService` is provided by the
 * global `PrismaModule`, so it does not need to be imported here. The service
 * is exported so other modules (e.g. Auth during registration) can reuse tenant
 * business logic.
 */
@Module({
  controllers: [TenantsController],
  providers: [TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
