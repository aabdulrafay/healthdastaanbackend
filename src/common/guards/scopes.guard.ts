import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRED_SCOPES_KEY } from '../decorators/require-scopes.decorator';

@Injectable()
export class ScopesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredScopes = this.reflector.getAllAndOverride<string[]>(REQUIRED_SCOPES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredScopes || requiredScopes.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const user = req?.user;
    if (!user) {
      return false;
    }

    // Scope enforcement applies to OAuth2 machine-to-machine tokens
    if (user.role !== 'api_client' && !user.roles?.includes('api_client')) {
      return true;
    }

    const tokenScopes: string[] = Array.isArray(user.scopes) ? user.scopes : [];
    const missing = requiredScopes.filter((s) => !tokenScopes.includes(s));
    if (missing.length > 0) {
      throw new ForbiddenException({
        resourceType: 'OperationOutcome',
        issue: [
          {
            severity: 'error',
            code: 'forbidden',
            diagnostics: `Missing required OAuth2 scope(s): ${missing.join(', ')}`,
          },
        ],
        errorCode: 'INSUFFICIENT_SCOPE',
        message: `Missing required scope(s): ${missing.join(', ')}`,
      });
    }

    return true;
  }
}
