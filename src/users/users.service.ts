import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateUserDto } from './dto/create-user.dto';
import type { UserEntity } from './entities/user.entity';

/**
 * bcrypt cost factor. Kept in sync with the auth registration flow and seeder.
 */
const BCRYPT_ROUNDS = 12;

/**
 * Prisma unique-constraint violation code.
 * @see https://www.prisma.io/docs/reference/api-reference/error-reference#p2002
 */
const PRISMA_UNIQUE_CONSTRAINT_VIOLATION = 'P2002';

/**
 * Explicit column selection for user reads.
 *
 * Critically, `passwordHash` is excluded, so it is never fetched from the
 * database for any read/response path in this service. Declared once to keep
 * every query returning the same safe shape.
 */
const USER_SELECT = {
  id: true,
  email: true,
  role: true,
  tenantId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

/**
 * Business logic for the user aggregate, scoped to a tenant.
 *
 * Tenant isolation invariant: **every** query is filtered by `tenantId`, and
 * that `tenantId` is always supplied by the caller from the trusted route
 * parameter / JWT — never from the request body. This guarantees a tenant
 * administrator can only ever observe or mutate rows within their own tenant,
 * independent of the transport-layer guards (defence in depth).
 */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lists all users belonging to the given tenant, ordered by creation time.
   */
  async findAll(tenantId: string): Promise<UserEntity[]> {
    return this.prisma.user.findMany({
      where: { tenantId },
      select: USER_SELECT,
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Fetches a single user by id, scoped to the given tenant.
   *
   * The `tenantId` is part of the `where` clause (not applied post-hoc), so a
   * user id from another tenant simply resolves to "not found" rather than
   * leaking existence across tenant boundaries.
   *
   * @throws {NotFoundException} when no matching user exists in this tenant.
   */
  async findOne(tenantId: string, userId: string): Promise<UserEntity> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: USER_SELECT,
    });

    if (!user) {
      throw new NotFoundException(`User "${userId}" not found in this tenant`);
    }

    return user;
  }

  /**
   * Creates a user inside the given tenant.
   *
   * The password is hashed with bcrypt (cost {@link BCRYPT_ROUNDS}) before
   * persistence; the plaintext is never stored. The returned entity omits the
   * hash entirely.
   *
   * @throws {ConflictException} when the email already exists (globally unique).
   */
  async create(tenantId: string, dto: CreateUserDto): Promise<UserEntity> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    try {
      return await this.prisma.user.create({
        data: {
          email: dto.email,
          passwordHash,
          role: dto.role ?? Role.USER,
          tenantId,
        },
        select: USER_SELECT,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === PRISMA_UNIQUE_CONSTRAINT_VIOLATION
      ) {
        throw new ConflictException(`A user with email "${dto.email}" already exists`);
      }
      throw error;
    }
  }

  /**
   * Deletes a user by id, scoped to the given tenant.
   *
   * Existence is verified within the tenant first (via {@link findOne}) so that
   * a delete targeting another tenant's user yields a 404 rather than silently
   * affecting zero rows or crossing the tenant boundary.
   *
   * @throws {NotFoundException} when no matching user exists in this tenant.
   */
  async remove(tenantId: string, userId: string): Promise<void> {
    // Ensures the user exists within this tenant before deletion (throws 404 otherwise).
    await this.findOne(tenantId, userId);

    await this.prisma.user.delete({
      where: { id: userId },
    });
  }
}
