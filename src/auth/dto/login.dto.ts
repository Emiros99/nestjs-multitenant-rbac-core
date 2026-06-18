import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Credentials submitted to the login endpoint.
 *
 * Validation here is intentionally lightweight: the goal is to reject
 * obviously malformed input cheaply, not to leak whether a given account
 * exists. Authentication failures are answered with a single, uniform error
 * to prevent user enumeration.
 */
export class LoginDto {
  @ApiProperty({
    description: 'The account email address.',
    example: 'admin@tenant-a.test',
    format: 'email',
  })
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({
    description: 'The account password.',
    example: 'Password123!',
    minLength: 8,
    maxLength: 128,
  })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}
