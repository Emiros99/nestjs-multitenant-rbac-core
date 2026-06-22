import { ApiProperty } from '@nestjs/swagger';

/**
 * Serializable representation of a tenant returned by the API.
 *
 * Modeled explicitly (rather than leaking the Prisma type) so the public
 * contract is decoupled from the persistence layer and documented via Swagger.
 */
export class TenantEntity {
  @ApiProperty({
    description: 'Unique identifier of the tenant.',
    example: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
    format: 'uuid',
  })
  id!: string;

  @ApiProperty({
    description: 'Human-readable display name of the tenant.',
    example: 'Acme Corporation',
  })
  name!: string;

  @ApiProperty({
    description: 'URL-safe unique identifier of the tenant.',
    example: 'acme-corporation',
  })
  slug!: string;

  @ApiProperty({
    description: 'Timestamp at which the tenant was created.',
    example: '2026-01-01T12:00:00.000Z',
    format: 'date-time',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Timestamp at which the tenant was last updated.',
    example: '2026-01-01T12:00:00.000Z',
    format: 'date-time',
  })
  updatedAt!: Date;
}
