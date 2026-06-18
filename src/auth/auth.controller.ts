import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Request } from 'express';
import { ExtractJwt } from 'passport-jwt';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RateLimit } from '../redis/decorators/rate-limit.decorator';
import { AuthService, LoginResult } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { AuthenticatedUser } from './interfaces/authenticated-user.interface';

/**
 * HTTP surface for authentication.
 *
 * Registration and login are `@Public()` (no token required) but login is
 * additionally protected by a stricter per-IP rate limit to blunt credential
 * stuffing / brute-force attempts. Logout and the profile endpoint require a
 * valid Bearer token, enforced globally by the JwtAuthGuard.
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly jwtService: JwtService,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register a new tenant and its first administrator.',
  })
  @ApiCreatedResponse({
    description: 'The tenant and admin user were created; an access token is returned.',
  })
  register(@Body() dto: RegisterDto): Promise<LoginResult> {
    return this.authService.register(dto);
  }

  @Public()
  @RateLimit({ limit: 5, ttlSeconds: 60 })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email and password.' })
  @ApiOkResponse({ description: 'Authentication succeeded; an access token is returned.' })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials.' })
  login(@Body() dto: LoginDto): Promise<LoginResult> {
    return this.authService.login(dto);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Revoke the current access token (blacklist its jti).',
  })
  @ApiNoContentResponse({ description: 'The token was revoked.' })
  async logout(@CurrentUser() user: AuthenticatedUser, @Req() request: Request): Promise<void> {
    const token = ExtractJwt.fromAuthHeaderAsBearerToken()(request);
    if (!token) {
      // The global guard guarantees a token reached this handler; this is a
      // defensive fallback that keeps the type non-nullable.
      throw new UnauthorizedException('Missing bearer token.');
    }

    // The token is already signature-verified by the global guard; decoding
    // here only reads the `exp` claim so the blacklist TTL matches the token's
    // remaining lifetime exactly.
    const decoded: unknown = this.jwtService.decode(token);
    const tokenExp =
      typeof decoded === 'object' &&
      decoded !== null &&
      'exp' in decoded &&
      typeof decoded.exp === 'number'
        ? decoded.exp
        : 0;

    await this.authService.logout(user, tokenExp);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Return the currently authenticated principal.' })
  @ApiOkResponse({ description: 'The authenticated user.' })
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }
}
