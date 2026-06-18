import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { Observable } from 'rxjs';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';

/**
 * Global authentication guard.
 *
 * Applied first in the global guard chain, it enforces a valid Bearer JWT on
 * every route by default (secure-by-default). Routes explicitly annotated with
 * `@Public()` are allowed through without authentication, which is how the
 * health probe and the register/login endpoints stay open.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  /**
   * Short-circuits authentication for routes flagged `@Public()`; otherwise
   * delegates to the standard passport-jwt verification pipeline.
   */
  canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    return super.canActivate(context);
  }
}
