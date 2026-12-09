import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from 'src/modules/auth/auth.service';
import { REQUIRE_COMPLETE_PROFILE_KEY } from '../decorators/require-complete-profile.decorator';

@Injectable()
export class ProfileCompletionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      REQUIRE_COMPLETE_PROFILE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredRoles?.length) return true;

    const user = context.switchToHttp().getRequest().user as
      | { id?: string; activeRole?: string; roles?: string[] }
      | undefined;
    if (!user?.id) {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: 'Authentication is required to check profile completion.',
      });
    }

    const role =
      (user.activeRole && requiredRoles.includes(user.activeRole) && user.activeRole) ||
      user.roles?.find((userRole) => requiredRoles.includes(userRole));
    if (!role) return true;

    await this.authService.assertProfileComplete(user.id, role);
    return true;
  }
}
