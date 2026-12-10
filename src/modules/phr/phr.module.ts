import { Module } from '@nestjs/common';
import { PhrController } from './phr.controller';
import { PhrService } from './phr.service';
import { PhrRepository } from './phr.repository';
import { ConsentModule } from '../consent/consent.module';
import { AuditModule } from '../audit/audit.module';
import { PractitionerCapabilityGuard } from 'src/common/guards/practitioner-capability.guard';

@Module({
  imports: [ConsentModule, AuditModule],
  controllers: [PhrController],
  providers: [PhrService, PhrRepository, PractitionerCapabilityGuard],
  exports: [PhrService, PhrRepository],
})
export class PhrModule {}
