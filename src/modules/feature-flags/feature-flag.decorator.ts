import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiServiceUnavailableResponse } from '@nestjs/swagger';
import { FeatureUnavailableResponseDto } from 'src/common/dto/api-response.dto';

export const FEATURE_FLAG_KEY = 'feature_flag_key';
export const RequireFeatureFlag = (flagKey: string) => applyDecorators(
  SetMetadata(FEATURE_FLAG_KEY, flagKey),
  ApiServiceUnavailableResponse({ type: FeatureUnavailableResponseDto }),
);
