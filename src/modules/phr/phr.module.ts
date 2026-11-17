import { Module } from '@nestjs/common';
import { PhrController } from './phr.controller';
import { PhrService } from './phr.service';
import { PhrRepository } from './phr.repository';
import { ConsentModule } from '../consent/consent.module';

@Module({
  imports: [ConsentModule],
  controllers: [PhrController],
  providers: [PhrService, PhrRepository],
  exports: [PhrService, PhrRepository],
})
export class PhrModule {}
