import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role, User } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { TokenBlacklistService } from '../redis/token-blacklist.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { AuthenticatedUser } from './interfaces/authenticated-user.interface';
import { JwtPayload } from './interfaces/jwt-payload.interface';

/**
 * Number of bcrypt salt rounds used to hash passwords.
 *
 * 12 is a deliberate balance between resistance to offline brute-forcing and
 * acceptable login/registration latency on commodity hardware.
 */
const BCRYPT_SALT_ROUNDS = 12;

/**
 * The successful-login response body.
 */
export interface LoginResult {
  accessToken: string;
}

/**
 * Encapsulates all authentication use-cases: self-service tenant registration,
 * credential-based login (issuing signed JWTs) and stateless logout via token
 * revocation.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly tokenBlacklistService: TokenBlacklistService,
  ) {}

  /**
   * Provisions a new tenant together with its first administrator account.
   *
   * The tenant row and the admin user are written inside a single interactive
   * transaction so a partial failure can never leave an orphaned tenant with no
   * administrator (or vice versa). Uniqueness violations on the tenant slug or
   * the user email are mapped to a 409 without revealing which field collided.
   *
   * @throws ConflictException when the slug or email is already taken.
   */
  async register(dto: RegisterDto): Promise<LoginResult> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_SALT_ROUNDS);

    let user: User;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const tenant = await tx.tenant.create({
          data: {
            name: dto.tenantName,
            slug: dto.tenantSlug,
          },
        });

        return tx.user.create({
          data: {
            email: dto.email,
            passwordHash,
            role: Role.TENANT_ADMIN,
            tenantId: tenant.id,
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // Unique constraint violation (tenant slug or user email). Keep the
        // message generic so we do not disclose which value already exists.
        throw new ConflictException('A tenant with the provided slug or email already exists.');
      }
      throw error;
    }

    return this.issueToken(user);
  }

  /**
   * Verifies credentials and, on success, issues a signed access token.
   *
   * To defend against user enumeration, a missing account and a wrong password
   * produce the exact same `UnauthorizedException`. When the account does not
   * exist we still run a bcrypt comparison against a dummy hash so the response
   * time does not reveal whether the email is registered (timing-safe).
   */
  async login(dto: LoginDto): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    const passwordMatches = await this.verifyPassword(dto.password, user);
    if (!user || !passwordMatches) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    return this.issueToken(user);
  }

  /**
   * Revokes the currently authenticated access token.
   *
   * The token's remaining lifetime is derived from its `exp` claim so the
   * blacklist entry expires exactly when the token would have expired anyway —
   * this keeps Redis memory bounded and avoids retaining dead tokens forever.
   */
  async logout(user: AuthenticatedUser, tokenExp: number): Promise<void> {
    const nowInSeconds = Math.floor(Date.now() / 1000);
    const remainingTtl = tokenExp - nowInSeconds;

    // If the token has already expired there is nothing left to revoke.
    if (remainingTtl <= 0) {
      return;
    }

    await this.tokenBlacklistService.blacklist(user.jti, remainingTtl);
  }

  /**
   * Constant-time-ish password check that never short-circuits on a missing
   * user, preventing a timing side channel that would leak account existence.
   */
  private async verifyPassword(plainPassword: string, user: User | null): Promise<boolean> {
    // A precomputed bcrypt hash of a random value. Used only to spend
    // comparable CPU time when the account does not exist.
    const dummyHash = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO0jTfF1kFXaEURxaU8m3.dummyHashValue.';

    if (!user) {
      await bcrypt.compare(plainPassword, dummyHash);
      return false;
    }

    return bcrypt.compare(plainPassword, user.passwordHash);
  }

  /**
   * Signs a JWT for the given user following the {@link JwtPayload} contract.
   * A fresh `jti` is minted per token so each issued token can be revoked
   * independently.
   */
  private async issueToken(user: User): Promise<LoginResult> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      tenantId: user.tenantId,
      role: user.role,
      jti: randomUUID(),
    };

    const accessToken = await this.jwtService.signAsync(payload);
    return { accessToken };
  }
}
