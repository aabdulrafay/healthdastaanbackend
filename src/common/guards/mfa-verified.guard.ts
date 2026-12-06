import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';

@Injectable()
export class MfaVerifiedGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request?.user;

    if (!user || user.mfaVerified !== true) {
      throw new ForbiddenException({
        errorCode: 'MFA_REQUIRED',
        message: 'Multi-factor authentication verification is required for administrative access.',
      });
    }

    return true;
  }
}
