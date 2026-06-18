import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtModuleOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import type { SignOptions } from 'jsonwebtoken';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';

/**
 * Authentication module.
 *
 * Wires up passport-jwt and configures the JwtModule asynchronously so the
 * signing secret and token lifetime are sourced from validated configuration
 * rather than hard-coded. PrismaService and TokenBlacklistService are provided
 * by the global PrismaModule and RedisModule respectively, so they are not
 * re-imported here.
 */
@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService): JwtModuleOptions => ({
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          // The env validation guarantees this is a valid `ms` duration string
          // (e.g. "15m"), so the cast to the library's branded type is safe.
          expiresIn: configService.getOrThrow<string>('JWT_EXPIRES_IN') as SignOptions['expiresIn'],
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}
