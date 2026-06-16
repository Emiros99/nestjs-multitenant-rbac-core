import { plainToInstance, Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

/**
 * Supported runtime environments.
 */
export enum NodeEnv {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

/**
 * Strongly-typed representation of every environment variable the application
 * depends on. The class is validated once at bootstrap so the process fails
 * fast (before accepting traffic) when configuration is missing or malformed.
 */
export class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV!: NodeEnv;

  @Transform(({ value }) => parseInt(String(value), 10))
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT!: number;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsString()
  @IsNotEmpty()
  REDIS_HOST!: string;

  @Transform(({ value }) => parseInt(String(value), 10))
  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT!: number;

  @IsString()
  @MinLength(32, {
    message: 'JWT_SECRET must be at least 32 characters long for adequate entropy.',
  })
  JWT_SECRET!: string;

  // Duration string consumed by @nestjs/jwt (e.g. "15m", "1h", "7d").
  @IsString()
  @Matches(/^\d+(ms|s|m|h|d)$/, {
    message: 'JWT_EXPIRES_IN must be a duration string such as "15m", "1h" or "7d".',
  })
  JWT_EXPIRES_IN!: string;

  @Transform(({ value }) => parseInt(String(value), 10))
  @IsInt()
  @Min(1)
  RATE_LIMIT_TTL_SECONDS!: number;

  @Transform(({ value }) => parseInt(String(value), 10))
  @IsInt()
  @Min(1)
  RATE_LIMIT_MAX!: number;
}

/**
 * ConfigModule validation hook.
 *
 * Coerces the raw `process.env` map into a typed, validated instance. Any
 * violation aborts application startup with an aggregated, human-readable
 * error message.
 */
export function validate(config: Record<string, unknown>): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: false,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
    forbidUnknownValues: false,
  });

  if (errors.length > 0) {
    const messages = errors
      .map((error) => Object.values(error.constraints ?? {}).join(', '))
      .join('; ');
    throw new Error(`Invalid environment configuration: ${messages}`);
  }

  return validatedConfig;
}
