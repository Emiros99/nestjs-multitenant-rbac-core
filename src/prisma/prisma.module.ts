import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * Global Prisma module.
 *
 * Marking it @Global means any feature module can inject PrismaService without
 * having to import PrismaModule explicitly, which keeps the database access
 * layer as a single shared singleton across the application.
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
