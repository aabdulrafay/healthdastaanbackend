import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { HealthService } from './health.service';
import { HealthResponseDto, ReadinessResponseDto } from './health.dto';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'System liveness health check probe' })
  @ApiResponse({
    status: 200,
    description: 'System health status including DB and AI connectivity',
    type: HealthResponseDto,
  })
  async getHealth(): Promise<HealthResponseDto> {
    return this.healthService.checkHealth();
  }

  @Get('ready')
  @ApiOperation({ summary: 'System readiness check probe (Database and HAPI FHIR)' })
  @ApiResponse({
    status: 200,
    description: 'Database and HAPI FHIR are ready',
    type: ReadinessResponseDto,
  })
  @ApiResponse({
    status: 503,
    description: 'Database or HAPI FHIR is unavailable',
  })
  async getReadiness(): Promise<ReadinessResponseDto> {
    return this.healthService.checkReadiness();
  }
}
