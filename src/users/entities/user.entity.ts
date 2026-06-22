import { ApiProperty } from '@nestjs/swagger';
import { Role } from '@prisma/client';

/**
 * Serializable representation of a user returned by the API.
 *
 * Deliberately omits `passwordHash`: the sensitive credential must never leave
 * the persistence layer. The service selects only these columns so the hash is
 * never even loaded into memory for responses.
 */
export class UserEntity {
  @ApiProperty({
    description: 'Unique identifier of the user.',
    example: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
    format: 'uuid',
  })
  id!: string;

  @ApiProperty({
    description: 'Email address of the user.',
    example: 'jane.doe@acme.test',
    format: 'email',
  })
  email!: string;

  @ApiProperty({
    description: 'Role of the user within their tenant.',
    enum: Role,
    example: Role.USER,
  })
  role!: Role;

  @ApiProperty({
    description: 'Identifier of the tenant this user belongs to.',
    example: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
    format: 'uuid',
  })
  tenantId!: string;

  @ApiProperty({
    description: 'Timestamp at which the user was created.',
    example: '2026-01-01T12:00:00.000Z',
    format: 'date-time',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Timestamp at which the user was last updated.',
    example: '2026-01-01T12:00:00.000Z',
    format: 'date-time',
  })
  updatedAt!: Date;
}
