import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * Payload for self-service registration.
 *
 * A single request provisions a brand-new tenant together with its first
 * administrator account (role `TENANT_ADMIN`). Both the human-readable tenant
 * name and the URL-safe slug are validated strictly so tenant records stay
 * clean and slugs remain routable and unique.
 */
export class RegisterDto {
  @ApiProperty({
    description: 'Human-readable name of the tenant/organization to create.',
    example: 'Acme Corporation',
    minLength: 2,
    maxLength: 100,
  })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  tenantName!: string;

  @ApiProperty({
    description:
      'URL-safe unique tenant identifier. Lowercase letters, digits and ' +
      'single hyphens only; must start and end with an alphanumeric character.',
    example: 'acme-corp',
    minLength: 2,
    maxLength: 50,
  })
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      'tenantSlug must be lowercase alphanumeric with single hyphens as ' +
      'separators (e.g. "acme-corp").',
  })
  tenantSlug!: string;

  @ApiProperty({
    description: 'Email address of the initial tenant administrator.',
    example: 'admin@acme-corp.com',
    format: 'email',
  })
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({
    description:
      'Administrator password. Minimum 8 characters and must include at ' +
      'least one lowercase letter, one uppercase letter, one digit and one ' +
      'special character.',
    example: 'Password123!',
    minLength: 8,
    maxLength: 128,
  })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/, {
    message:
      'password must contain at least one lowercase letter, one uppercase ' +
      'letter, one digit and one special character.',
  })
  password!: string;
}
