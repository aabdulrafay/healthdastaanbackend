import { SetMetadata } from '@nestjs/common';

export const REQUIRE_COMPLETE_PROFILE_KEY = 'requireCompleteProfile';

export const RequireCompleteProfile = (roles: string | string[]) =>
  SetMetadata(REQUIRE_COMPLETE_PROFILE_KEY, Array.isArray(roles) ? roles : [roles]);
