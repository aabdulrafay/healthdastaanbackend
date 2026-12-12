import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FEATURE_FLAG_KEY } from './feature-flag.decorator';
import { errorEntry } from 'src/common/utils/api-error.util';
import { DEFAULT_FEATURE_FLAGS, FeatureFlagsService } from './feature-flags.service';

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
      const group = DEFAULT_FEATURE_FLAGS.find(({ key }) => key === requiredFlag)?.serviceGroup;
      const errorCode = group ? 'SERVICE_TEMPORARILY_DISABLED' : 'FEATURE_DISABLED';
      throw new ServiceUnavailableException({
        errorCode,
        feature: requiredFlag,
        message: errorEntry(errorCode)!.messageEn,
      });
    }

    return true;
  }
}
