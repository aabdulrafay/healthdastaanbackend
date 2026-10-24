import { Injectable } from '@nestjs/common';
import { MentalHealthRepository } from './mental-health.repository';

@Injectable()
export class MentalHealthService {
  constructor(private readonly mentalHealthRepository: MentalHealthRepository) {}

  // Placeholder for future mental-health domain workflows & AI integrations
}
