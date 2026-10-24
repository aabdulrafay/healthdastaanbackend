import { Injectable } from '@nestjs/common';
import { PhrRepository } from './phr.repository';

@Injectable()
export class PhrService {
  constructor(private readonly phrRepository: PhrRepository) {}

  // Placeholder for future PHR domain rules and FHIR resource orchestration
}
