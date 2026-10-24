import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { MentalHealthService } from './mental-health.service';

@ApiTags('Mental Health')
@Controller('mental-health')
export class MentalHealthController {
  constructor(private readonly mentalHealthService: MentalHealthService) {}

  // Placeholder for future mental-health endpoints (validation and delegation only)
}
