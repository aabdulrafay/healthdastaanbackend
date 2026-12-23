import { Controller, Get, Header, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { envelope } from 'src/common/utils/envelope.util';
import { ReferenceService } from './reference.service';

@ApiTags('Reference')
@Controller('reference')
export class ReferenceController {
  constructor(private readonly referenceService: ReferenceService) {}

  @Get('practitioner-categories')
  @Header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=300')
  @ApiOperation({ summary: 'List active practitioner categories and capability flags' })
  @ApiResponse({ status: 200, description: 'Cached practitioner category reference list' })
  async listPractitionerCategories(@Req() request: Request) {
    return envelope(await this.referenceService.listPractitionerCategories(), request);
  }

  @Get('qualifications')
  @Header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=300')
  @ApiOperation({ summary: 'List active practitioner qualification references' })
  @ApiResponse({ status: 200, description: 'Cached qualification reference list' })
  async listQualifications(@Req() request: Request) {
    return envelope(await this.referenceService.listQualifications(), request);
  }

  @Get('specializations')
  @Header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=300')
  @ApiOperation({ summary: 'List active practitioner specialization references' })
  @ApiResponse({ status: 200, description: 'Cached specialization reference list' })
  async listSpecializations(@Req() request: Request) {
    return envelope(await this.referenceService.listSpecializations(), request);
  }

  @Get('fee-schedule')
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=60')
  @ApiOperation({ summary: 'Get active day/night consultation fee schedule' })
  @ApiResponse({ status: 200, description: 'Day and night fee schedule hours and timezone' })
  async getFeeSchedule(@Req() request: Request) {
    return envelope(await this.referenceService.getFeeSchedule(), request);
  }
}
