import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateTenantDto } from './dto/create-tenant.dto';
import type { TenantEntity } from './entities/tenant.entity';

/**
 * Prisma unique-constraint violation code.
 * @see https://www.prisma.io/docs/reference/api-reference/error-reference#p2002
 */
const PRISMA_UNIQUE_CONSTRAINT_VIOLATION = 'P2002';

/**
 * Explicit column selection for tenant reads. Declared once so every query
 * returns a stable, well-defined shape (and never accidentally over-fetches).
 */
const TENANT_SELECT = {
  id: true,
  name: true,
  slug: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TenantSelect;

/**
 * Business logic for the tenant aggregate.
 *
 * Access control (who may list or create tenants) is enforced at the transport
 * layer by the controller's guards; this service focuses on persistence and
 * invariants.
 */
@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns every tenant, ordered by creation time.
   *
   * Intended for platform superusers only; the controller restricts the route
   * with `@Roles(SUPERADMIN)`.
   */
  async findAll(): Promise<TenantEntity[]> {
    return this.prisma.tenant.findMany({
      select: TENANT_SELECT,
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Returns a single tenant by id.
   *
   * @throws {NotFoundException} when no tenant exists with the given id.
   */
  async findOne(id: string): Promise<TenantEntity> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      select: TENANT_SELECT,
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant "${id}" not found`);
    }

    return tenant;
  }

  /**
   * Creates a new tenant.
   *
   * @throws {ConflictException} when a tenant with the same slug already exists.
   */
  async create(dto: CreateTenantDto): Promise<TenantEntity> {
    try {
      return await this.prisma.tenant.create({
        data: {
          name: dto.name,
          slug: dto.slug,
        },
        select: TENANT_SELECT,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === PRISMA_UNIQUE_CONSTRAINT_VIOLATION
      ) {
        throw new ConflictException(`A tenant with slug "${dto.slug}" already exists`);
      }
      throw error;
    }
  }
}
