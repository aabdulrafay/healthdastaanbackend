import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from 'src/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FeatureFlagsService } from '../feature-flags';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsRepository } from './appointments.repository';
import { AppointmentsService } from './appointments.service';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../auth/auth.service';

describe('AppointmentsController', () => {
  let controller: AppointmentsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AppointmentsController],
      providers: [
        AppointmentsService,
        AppointmentsRepository,
        { provide: PrismaService, useValue: {} },
        { provide: AuditService, useValue: { log: jest.fn(), logInTransaction: jest.fn() } },
        {
          provide: FeatureFlagsService,
          useValue: {
            getFlagDetails: jest
              .fn()
              .mockResolvedValue({ isEnabled: true, disabledReason: null }),
          },
        },
        { provide: AuthService, useValue: { assertProfileComplete: jest.fn() } },
        Reflector,
      ],
    }).compile();

    controller = module.get<AppointmentsController>(AppointmentsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
