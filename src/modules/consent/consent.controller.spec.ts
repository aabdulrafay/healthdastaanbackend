import { Test, TestingModule } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { ConsentController } from './consent.controller';
import { AccessLogController } from './access-log.controller';
import { ConsentService } from './consent.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { FeatureFlagsGuard } from '../feature-flags/feature-flags.guard';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';

import { ConsentGranteeType, ConsentDataType, ConsentPurpose, ConsentStatus } from '@prisma/client';

describe('ConsentController & AccessLogController (Unit Tests)', () => {
  let consentController: ConsentController;
  let accessLogController: AccessLogController;
  let consentService: jest.Mocked<ConsentService>;

  const mockUser: AuthenticatedUser = {
    id: 'user-patient-1',
    roles: ['patient'],
    status: 'active',
    patientId: 'patient-1',
  };

  const mockRequest = {
    requestId: 'req-test-123',
    headers: {},
  } as any;

  beforeEach(async () => {
    const mockService = {
      grantConsent: jest.fn(),
      listMyConsents: jest.fn(),
      withdrawConsent: jest.fn(),
      listReceivedConsents: jest.fn(),
      getPatientAccessLogs: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ConsentController, AccessLogController],
      providers: [
        { provide: ConsentService, useValue: mockService },
        {
          provide: FeatureFlagsService,
          useValue: { getFlagDetails: jest.fn().mockResolvedValue({ isEnabled: true }) },
        },
        Reflector,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(FeatureFlagsGuard)
      .useValue({ canActivate: () => true })
      .compile();

    consentController = module.get<ConsentController>(ConsentController);
    accessLogController = module.get<AccessLogController>(AccessLogController);
    consentService = module.get(ConsentService);
  });

  describe('ConsentController', () => {
    it('POST /v1/consents -> should wrap granted consent in ApiResponse envelope', async () => {
      const grantResult = {
        id: 'c-1',
        patientId: 'patient-1',
        granteeType: ConsentGranteeType.practitioner,
        granteeId: 'practitioner-1',
        dataType: ConsentDataType.all,
        purpose: ConsentPurpose.treatment,
        status: ConsentStatus.active,
      };

      consentService.grantConsent.mockResolvedValue(grantResult as any);

      const response = await consentController.grantConsent(
        mockUser,
        {
          granteeType: ConsentGranteeType.practitioner,
          granteeId: 'practitioner-1',
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          periodEnd: '2027-01-01T00:00:00Z',
        },
        mockRequest,
      );

      expect(response).toEqual({
        success: true,
        data: grantResult,
        requestId: 'req-test-123',
      });
      expect(consentService.grantConsent).toHaveBeenCalledWith(
        mockUser,
        expect.any(Object),
        expect.any(Object),
      );
    });

    it('GET /v1/consents/me -> should return paginated envelope', async () => {
      const paginatedResult = {
        items: [{ id: 'c-1' }],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      };

      consentService.listMyConsents.mockResolvedValue(paginatedResult as any);

      const response = await consentController.listMyConsents(
        mockUser,
        { page: 1, limit: 20 },
        mockRequest,
      );

      expect(response).toEqual({
        success: true,
        data: paginatedResult.items,
        meta: paginatedResult.meta,
        requestId: 'req-test-123',
      });
    });

    it('POST /v1/consents/:id/withdraw -> should return withdrawn record envelope', async () => {
      const withdrawnRecord = {
        id: 'c-1',
        status: ConsentStatus.withdrawn,
      };

      consentService.withdrawConsent.mockResolvedValue(withdrawnRecord as any);

      const response = await consentController.withdrawConsent(
        mockUser,
        'c-1',
        { withdrawnReason: 'Doctor relocated' },
        mockRequest,
      );

      expect(response).toEqual({
        success: true,
        data: withdrawnRecord,
        requestId: 'req-test-123',
      });
    });

    it('GET /v1/consents/received -> should return received consents envelope', async () => {
      const receivedResult = {
        items: [{ id: 'c-received-1' }],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      };

      consentService.listReceivedConsents.mockResolvedValue(receivedResult as any);

      const response = await consentController.listReceivedConsents(
        mockUser,
        { page: 1, limit: 20 },
        mockRequest,
      );

      expect(response).toEqual({
        success: true,
        data: receivedResult.items,
        meta: receivedResult.meta,
        requestId: 'req-test-123',
      });
    });

    it('GET /v1/consents/access-log/me -> should return patient access logs via sub-route alias', async () => {
      const logsResult = {
        items: [{ id: 'log-1', actionCode: 'consent.grant' }],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      };

      consentService.getPatientAccessLogs.mockResolvedValue(logsResult as any);

      const response = await consentController.getAccessLogsUnderConsents(
        mockUser,
        { page: 1, limit: 20 },
        mockRequest,
      );

      expect(response).toEqual({
        success: true,
        data: logsResult.items,
        meta: logsResult.meta,
        requestId: 'req-test-123',
      });
    });
  });

  describe('AccessLogController', () => {
    it('GET /v1/access-log/me -> should return access logs envelope', async () => {
      const logsResult = {
        items: [{ id: 'log-1', actionCode: 'consent.check' }],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      };

      consentService.getPatientAccessLogs.mockResolvedValue(logsResult as any);

      const response = await accessLogController.getMyAccessLogs(
        mockUser,
        { page: 1, limit: 20 },
        mockRequest,
      );

      expect(response).toEqual({
        success: true,
        data: logsResult.items,
        meta: logsResult.meta,
        requestId: 'req-test-123',
      });
    });
  });
});
