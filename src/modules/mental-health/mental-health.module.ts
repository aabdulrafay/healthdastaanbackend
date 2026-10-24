import { Module } from '@nestjs/common';
import { MentalHealthController } from './mental-health.controller';
import { MentalHealthService } from './mental-health.service';
import { MentalHealthRepository } from './mental-health.repository';

@Module({
  controllers: [MentalHealthController],
  providers: [MentalHealthService, MentalHealthRepository],
  exports: [MentalHealthService],
})
export class MentalHealthModule {}
