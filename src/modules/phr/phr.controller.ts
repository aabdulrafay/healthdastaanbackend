import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PhrService } from './phr.service';

@ApiTags('PHR')
@Controller('phr')
export class PhrController {
  constructor(private readonly phrService: PhrService) {}

  // Placeholder for future PHR endpoints (validation and delegation only)
}
