import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Length, Matches } from 'class-validator';

/**
 * Payload for creating a new tenant. Restricted to `SUPERADMIN` callers via
 * the controller's `@Roles` metadata.
 */
export class CreateTenantDto {
  @ApiProperty({
    description: 'Human-readable display name of the tenant.',
    example: 'Acme Corporation',
    minLength: 2,
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @Length(2, 100)
  name!: string;

  @ApiProperty({
    description:
      'URL-safe unique identifier for the tenant. Lowercase letters, digits and single hyphens only.',
    example: 'acme-corporation',
    minLength: 2,
    maxLength: 63,
  })
  @IsString()
  @IsNotEmpty()
  @Length(2, 63)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      'slug must contain only lowercase letters, digits and single hyphens, and must not start or end with a hyphen.',
  })
  slug!: string;
}
