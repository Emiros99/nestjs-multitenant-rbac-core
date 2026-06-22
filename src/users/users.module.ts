import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

/**
 * Users feature module.
 *
 * Bundles the tenant-scoped user controller and service. `PrismaService` is
 * provided by the global `PrismaModule`. The service is exported so other
 * modules (e.g. Auth for login/registration lookups) can reuse it.
 */
@Module({
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
