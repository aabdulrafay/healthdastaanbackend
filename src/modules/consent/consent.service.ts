import { Injectable } from '@nestjs/common';
import { ConsentRepository } from './consent.repository';

@Injectable()
export class ConsentService {
  constructor(private readonly consentRepository: ConsentRepository) {}

  // Placeholder for future consent management business logic
}
