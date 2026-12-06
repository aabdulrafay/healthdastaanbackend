import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { ALLOW_APPLICATION_SESSION_KEY } from 'src/common/decorators/allow-application-session.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(@Optional() private readonly reflector?: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const allowed = (await super.canActivate(context)) as boolean;
    if (!allowed) {
      return false;
    }

    const request = context.switchToHttp().getRequest();
    const user = request?.user;
    if (user?.isApplicationSession) {
      const allowAppSession = this.reflector?.getAllAndOverride<boolean>(
        ALLOW_APPLICATION_SESSION_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (!allowAppSession) {
        throw new ForbiddenException({
          errorCode: 'FORBIDDEN',
          message: 'Application session token is not permitted to access this endpoint',
        });
      }
    }

    return true;
  }

  handleRequest(err: any, user: any, _info: any) {
    if (err || !user) {
      throw (
        err ||
        new UnauthorizedException({
          errorCode: 'UNAUTHORIZED',
          message: 'Authentication token is missing or invalid',
        })
      );
    }
    return user;
  }
}
