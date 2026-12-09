import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, Observable, switchMap } from 'rxjs';
import { AuthService } from 'src/modules/auth/auth.service';
import { REQUIRE_COMPLETE_PROFILE_KEY } from '../decorators/require-complete-profile.decorator';

@Injectable()
export class ProfileCompletionInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      REQUIRE_COMPLETE_PROFILE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredRoles?.length) return next.handle();

    const user = context.switchToHttp().getRequest().user as
      | { id?: string; activeRole?: string; roles?: string[] }
      | undefined;
    if (!user?.id) return next.handle();

    const role =
      (user.activeRole && requiredRoles.includes(user.activeRole) && user.activeRole) ||
      user.roles?.find((userRole) => requiredRoles.includes(userRole));
    if (!role) return next.handle();

    return from(this.authService.assertProfileComplete(user.id, role)).pipe(
      switchMap(() => next.handle()),
    );
  }
}
