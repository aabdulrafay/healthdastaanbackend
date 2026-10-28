import { ExecutionContext, ServiceUnavailableException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FeatureFlagsGuard } from './feature-flags.guard';
import { FeatureFlagsService } from './feature-flags.service';

describe('FeatureFlagsGuard', () => {
  let guard: FeatureFlagsGuard;
  let reflector: jest.Mocked<Reflector>;
  let featureFlagsService: jest.Mocked<FeatureFlagsService>;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    } as any;

    featureFlagsService = {
      getFlagDetails: jest.fn(),
    } as any;

    guard = new FeatureFlagsGuard(reflector, featureFlagsService);
  });

  const createMockContext = () =>
    ({
      getHandler: jest.fn(),
      getClass: jest.fn(),
    }) as unknown as ExecutionContext;

  it('should allow access if no feature flag is required', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    const result = await guard.canActivate(createMockContext());
    expect(result).toBe(true);
  });

  it('should allow access if required feature flag is enabled', async () => {
    reflector.getAllAndOverride.mockReturnValue('auth.login');
    featureFlagsService.getFlagDetails.mockResolvedValue({
      isEnabled: true,
      disabledReason: null,
    });

    const result = await guard.canActivate(createMockContext());
    expect(result).toBe(true);
    expect(featureFlagsService.getFlagDetails).toHaveBeenCalledWith('auth.login');
  });

  it('should throw ServiceUnavailableException (503) if feature flag is disabled', async () => {
    reflector.getAllAndOverride.mockReturnValue('auth.login');
    featureFlagsService.getFlagDetails.mockResolvedValue({
      isEnabled: false,
      disabledReason: 'System undergoing maintenance',
    });

    await expect(guard.canActivate(createMockContext())).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});

