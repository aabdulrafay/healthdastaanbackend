import { Test, TestingModule } from '@nestjs/testing';
import { MentalHealthController } from './mental-health.controller';
import { MentalHealthService } from './mental-health.service';
import { MentalHealthRepository } from './mental-health.repository';
import { PrismaService } from 'src/database/prisma.service';

describe('MentalHealthController', () => {
  let controller: MentalHealthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MentalHealthController],
      providers: [
        MentalHealthService,
        MentalHealthRepository,
        {
          provide: PrismaService,
          useValue: {},
        },
      ],
    }).compile();

    controller = module.get<MentalHealthController>(MentalHealthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
