import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { SessionStatusDto } from 'src/modules/auth/dto/session.dto';

export interface AuthenticatedUser {
  id: string;
  roles: string[];
  role?: string;
  activeRole?: string;
  status: string;
  nationalityCode?: string | null;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  patientId?: string | null;
  practitionerId?: string | null;
  practitionerVerificationStatus?: string | null;
  organizationIds?: string[];
  scopes?: string[];
  isApiClient?: boolean;
  fid?: string;
  sessionStatus?: SessionStatusDto;
  mfaVerified?: boolean;
  isApplicationSession?: boolean;
  applicationSessionId?: string;
}

export const CurrentUser = createParamDecorator(
  (data: keyof AuthenticatedUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;

    return data && user ? user[data] : user;
  },
);
