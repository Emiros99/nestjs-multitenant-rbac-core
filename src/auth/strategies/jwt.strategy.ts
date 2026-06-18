import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy, StrategyOptionsWithoutRequest } from 'passport-jwt';
import { TokenBlacklistService } from '../../redis/token-blacklist.service';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import { JwtPayload } from '../interfaces/jwt-payload.interface';

/**
 * Passport strategy that authenticates requests via a Bearer JWT.
 *
 * Beyond signature/expiry verification (handled by passport-jwt), `validate()`
 * enforces revocation by consulting the Redis token blacklist keyed on the
 * token's `jti`. A revoked (logged-out) token is rejected even while it is
 * still cryptographically valid, which is what makes stateless JWT logout
 * possible. The returned object becomes `request.user`.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly tokenBlacklistService: TokenBlacklistService,
  ) {
    // `getOrThrow` guarantees the secret is present; env validation already
    // asserts this at bootstrap, but this keeps the type non-nullable here.
    const options: StrategyOptionsWithoutRequest = {
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    };
    super(options);
  }

  /**
   * Runs after the token signature and expiry have been verified.
   *
   * @param payload The decoded, verified JWT payload.
   * @returns The authenticated principal attached to `request.user`.
   * @throws UnauthorizedException when the token has been revoked.
   */
  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    const isBlacklisted = await this.tokenBlacklistService.isBlacklisted(payload.jti);
    if (isBlacklisted) {
      throw new UnauthorizedException('Token has been revoked.');
    }

    return {
      userId: payload.sub,
      email: payload.email,
      tenantId: payload.tenantId,
      role: payload.role,
      jti: payload.jti,
    };
  }
}
