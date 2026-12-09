import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { ProfileCompletionGuard } from '../guards/profile-completion.guard';

export const REQUIRE_COMPLETE_PROFILE_KEY = 'requireCompleteProfile';

export const RequireCompleteProfile = (roles: string | string[]) =>
  applyDecorators(
    SetMetadata(REQUIRE_COMPLETE_PROFILE_KEY, Array.isArray(roles) ? roles : [roles]),
    UseGuards(ProfileCompletionGuard),
  );
