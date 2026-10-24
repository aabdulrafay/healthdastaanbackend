import { Module } from '@nestjs/common';
import { PhrController } from './phr.controller';
import { PhrService } from './phr.service';
import { PhrRepository } from './phr.repository';

@Module({
  controllers: [PhrController],
  providers: [PhrService, PhrRepository],
  exports: [PhrService],
})
export class PhrModule {}
