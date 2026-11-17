import { Module } from '@nestjs/common';
import { FhirController } from './fhir.controller';
import { FhirService } from './fhir.service';
import { FhirRepository } from './fhir.repository';
import { HapiFhirClient } from './hapi-fhir.client';
import { PhrModule } from '../phr/phr.module';
import { ConsentModule } from '../consent/consent.module';

@Module({
  imports: [PhrModule, ConsentModule],
  controllers: [FhirController],
  providers: [FhirService, FhirRepository, HapiFhirClient],
  exports: [FhirService, FhirRepository, HapiFhirClient],
})
export class FhirModule {}
