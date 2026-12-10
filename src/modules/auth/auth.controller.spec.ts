import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionPolicy } from './session-policy';
import { SessionService } from './session.service';
import { AuditService } from '../audit/audit.service';
import { AuthRepository } from './auth.repository';
import { PrismaService } from 'src/database/prisma.service';
import { FeatureFlagsGuard } from 'src/modules/feature-flags/feature-flags.guard';
import { FeatureFlagsService } from 'src/modules/feature-flags/feature-flags.service';
import { OrganizationsService } from '../organizations/organizations.service';

describe('AuthController', () => {
  let controller: AuthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        AuthService,
        SessionPolicy,
        SessionService,
        { provide: AuditService, useValue: {} },
        AuthRepository,
        {
          provide: PrismaService,
          useValue: {},
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn().mockReturnValue('mock_jwt_token'),
            verify: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: any) => defaultValue || 'mock_secret'),
          },
        },
        {
          provide: FeatureFlagsService,
          useValue: {
            isFeatureEnabled: jest.fn().mockResolvedValue(true),
            getFlagDetails: jest.fn().mockResolvedValue({ isEnabled: true, disabledReason: null }),
          },
        },
        {
          provide: OrganizationsService,
          useValue: {
            authenticateClientCredentials: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(FeatureFlagsGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
