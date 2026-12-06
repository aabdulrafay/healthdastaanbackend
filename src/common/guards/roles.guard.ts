import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  InternalServerErrorException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ModulesContainer, Reflector } from '@nestjs/core';
import { AdminRole, OrgStaffRole, UserRole } from '@prisma/client';
import { ROLES_KEY } from 'src/common/decorators/roles.decorator';
import { ALLOW_APPLICATION_SESSION_KEY } from 'src/common/decorators/allow-application-session.decorator';

export const VALID_SYSTEM_ROLES: ReadonlySet<string> = new Set<string>([
  ...Object.values(UserRole),
  ...Object.values(AdminRole),
  ...Object.values(OrgStaffRole).map((role) => `org_${role}`),
  'api_client',
]);

@Injectable()
export class RolesGuard implements CanActivate, OnModuleInit {
  constructor(
    private readonly reflector: Reflector,
    @Optional() private readonly modulesContainer?: ModulesContainer,
  ) {}

  /**
   * Validates that all configured role strings correspond to real system roles.
   */
  static assertValidRoles(roles: string[], contextLabel?: string): void {
    const unknownRoles = roles.filter((role) => !VALID_SYSTEM_ROLES.has(role));
    if (unknownRoles.length > 0) {
      const location = contextLabel ? ` on ${contextLabel}` : '';
      throw new InternalServerErrorException(
        `Invalid role configuration${location}: unknown role(s) [${unknownRoles.join(', ')}]`,
      );
    }
  }

  onModuleInit(): void {
    if (!this.modulesContainer) {
      return;
    }

    for (const moduleRef of this.modulesContainer.values()) {
      for (const wrapper of moduleRef.controllers.values()) {
        const instance = wrapper.instance;
        const metatype = wrapper.metatype;
        if (!metatype) continue;

        const classRoles = Reflect.getMetadata(ROLES_KEY, metatype) as string[] | undefined;
        if (Array.isArray(classRoles) && classRoles.length > 0) {
          RolesGuard.assertValidRoles(classRoles, metatype.name);
        }

        const prototype = instance ? Object.getPrototypeOf(instance) : metatype.prototype;
        if (!prototype) continue;

        for (const methodName of Object.getOwnPropertyNames(prototype)) {
          if (methodName === 'constructor') continue;
          const descriptor = Object.getOwnPropertyDescriptor(prototype, methodName);
          if (!descriptor || typeof descriptor.value !== 'function') continue;

          const methodRoles = Reflect.getMetadata(ROLES_KEY, descriptor.value) as
            | string[]
            | undefined;
          if (Array.isArray(methodRoles) && methodRoles.length > 0) {
            RolesGuard.assertValidRoles(methodRoles, `${metatype.name}.${methodName}`);
          }
        }
      }
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    RolesGuard.assertValidRoles(
      requiredRoles,
      `${context.getClass()?.name || 'UnknownController'}.${context.getHandler()?.name || 'handler'}`,
    );

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Access denied: user is not authenticated');
    }

    if (user.isApplicationSession) {
      const allowAppSession = this.reflector.getAllAndOverride<boolean>(
        ALLOW_APPLICATION_SESSION_KEY,
        [context.getHandler(), context.getClass()],
      );
      const allowsApplicantRole =
        requiredRoles.includes('patient') || requiredRoles.includes('practitioner');
      if (allowAppSession && allowsApplicantRole) {
        return true;
      }
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Application session token is not permitted to access this endpoint',
      });
    }

    const userRoles: string[] = Array.isArray(user.roles)
      ? user.roles
      : user.role
        ? [user.role]
        : [];

    if (userRoles.length === 0) {
      throw new ForbiddenException('Access denied: user role is not established');
    }

    const hasRole = requiredRoles.some((role) => userRoles.includes(role));
    if (!hasRole) {
      throw new ForbiddenException(
        `Access denied: required role(s) [${requiredRoles.join(', ')}], user has role(s) [${userRoles.join(', ')}]`,
      );
    }

    return true;
  }
}
