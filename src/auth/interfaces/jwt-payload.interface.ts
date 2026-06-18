import { Role } from '@prisma/client';

/**
 * Shape of the signed JWT access-token payload.
 *
 * `sub` follows the RFC 7519 registered-claim convention and carries the user
 * id. `jti` is a per-token unique identifier that enables targeted revocation
 * (logout) via the Redis-backed token blacklist. `tenantId` and `role` are
 * embedded so authorization decisions can be made without an extra database
 * round-trip on every request.
 */
export interface JwtPayload {
  /** Subject — the authenticated user's id. */
  sub: string;
  /** The user's email address. */
  email: string;
  /** The tenant the user belongs to (drives logical row-level isolation). */
  tenantId: string;
  /** The user's role within the RBAC model. */
  role: Role;
  /** Unique token id used for blacklist-based revocation. */
  jti: string;
}
