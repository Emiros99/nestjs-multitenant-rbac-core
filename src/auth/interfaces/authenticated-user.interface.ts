import { Role } from '@prisma/client';

/**
 * The principal attached to `request.user` after successful JWT authentication.
 *
 * This is the validated, application-facing projection of the token payload:
 * it renames `sub` to the more explicit `userId` and drops JWT-registered
 * claims (such as `iat`/`exp`) that are irrelevant to business logic. It is the
 * object surfaced by the `@CurrentUser()` decorator throughout the codebase.
 */
export interface AuthenticatedUser {
  /** The authenticated user's id. */
  userId: string;
  /** The user's email address. */
  email: string;
  /** The tenant the user belongs to. */
  tenantId: string;
  /** The user's role within the RBAC model. */
  role: Role;
  /** Unique token id of the presented access token. */
  jti: string;
}
