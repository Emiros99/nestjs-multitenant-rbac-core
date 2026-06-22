import { ApiProperty } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Roles a tenant administrator is allowed to assign. Excludes `SUPERADMIN`,
 * which is reserved for platform-level provisioning.
 */
const ASSIGNABLE_ROLES: readonly Role[] = [Role.TENANT_ADMIN, Role.USER];

/**
 * Payload for creating a user inside a tenant.
 *
 * Note: the tenant is **never** taken from this body. It is always derived from
 * the `:tenantId` route parameter (validated by the global `TenantAccessGuard`),
 * which prevents a caller from provisioning users into another tenant.
 *
 * `SUPERADMIN` cannot be assigned through this endpoint: creating platform
 * superusers is deliberately out of scope for tenant administration.
 */
export class CreateUserDto {
  @ApiProperty({
    description: 'Email address of the new user. Must be unique across the platform.',
    example: 'jane.doe@acme.test',
    format: 'email',
  })
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({
    description:
      'Plaintext password. Must be at least 8 characters and contain an uppercase letter, a lowercase letter, a digit and a special character.',
    example: 'Password123!',
    minLength: 8,
    maxLength: 128,
  })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/, {
    message:
      'password must contain at least one uppercase letter, one lowercase letter, one digit and one special character.',
  })
  password!: string;

  @ApiProperty({
    description: 'Role to assign within the tenant. Defaults to USER. SUPERADMIN is not permitted.',
    enum: ASSIGNABLE_ROLES,
    default: Role.USER,
    required: false,
  })
  @IsOptional()
  @IsIn(ASSIGNABLE_ROLES, {
    message: `role must be one of: ${ASSIGNABLE_ROLES.join(', ')}.`,
  })
  role?: Role;
}
