import { Test, TestingModule } from '@nestjs/testing';
import { PhrController } from './phr.controller';
import { PhrService } from './phr.service';
import { PhrRepository } from './phr.repository';
import { PrismaService } from 'src/database/prisma.service';

describe('PhrController', () => {
  let controller: PhrController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PhrController],
      providers: [
        PhrService,
        PhrRepository,
        {
          provide: PrismaService,
          useValue: {},
        },
      ],
    }).compile();

    controller = module.get<PhrController>(PhrController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
