import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ConsentService } from './consent.service';

@ApiTags('Consent')
@Controller('consent')
export class ConsentController {
  constructor(private readonly consentService: ConsentService) {}

  // Placeholder for future consent endpoints (validation and delegation only)
}
