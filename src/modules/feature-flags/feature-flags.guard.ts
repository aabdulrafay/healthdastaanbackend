import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FEATURE_FLAG_KEY } from './feature-flag.decorator';
import { FeatureFlagsService } from './feature-flags.service';

@Injectable()
export class FeatureFlagsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly featureFlagsService: FeatureFlagsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredFlag = this.reflector.getAllAndOverride<string>(FEATURE_FLAG_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredFlag) {
      return true;
    }

    const flagDetails = await this.featureFlagsService.getFlagDetails(requiredFlag);
    if (!flagDetails.isEnabled) {
      throw new ServiceUnavailableException(
        flagDetails.disabledReason
          ? `Feature '${requiredFlag}' is temporarily disabled: ${flagDetails.disabledReason}`
          : `Feature '${requiredFlag}' is temporarily disabled for maintenance. Please try again later.`,
      );
    }

    return true;
  }
}

