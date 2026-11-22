import {
  Controller,
  Get,
  Post,
  Param,
  UseGuards,
  HttpStatus,
  HttpCode,
  ParseUUIDPipe,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { Response } from 'express';
import { FhirService } from './fhir.service';
import { SyncPatientQueryDto } from './dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { SYSTEM_ORGANIZATION_ID } from 'src/database/constants';

@ApiTags('FHIR Interoperability (HL7 FHIR R4)')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('fhir')
export class FhirController {
  constructor(private readonly fhirService: FhirService) {}

  @Get('health')
  @ApiOperation({
    summary: 'Check HAPI FHIR Server Health',
    description:
      'Probes connectivity and latency against the live HAPI FHIR server at https://fhir.healthdastaan.com/metadata',
  })
  @ApiResponse({ status: 200, description: 'HAPI FHIR connection status and latency' })
  async checkHealth() {
    return this.fhirService.checkHapiFhirHealth();
  }

  @Get('patients/:id/\\$everything')
  @ApiOperation({
    summary: 'Export Patient Record ($everything)',
    description:
      'Generates a standard HL7 FHIR R4 collection Bundle containing all consented clinical records for the patient.',
  })
  @ApiParam({ name: 'id', description: 'Patient UUID' })
  @ApiResponse({
    status: 200,
    description:
      'FHIR R4 Bundle containing Patient, Encounters, Observations, Conditions, Documents',
  })
  @ApiResponse({ status: 403, description: 'Forbidden - No active consent granted' })
  @ApiResponse({ status: 404, description: 'Patient not found' })
  async exportPatientBundle(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Res() res: Response,
  ) {
    const bundle = await this.fhirService.exportPatientFhirBundle(user, patientId);
    res.setHeader('Content-Type', 'application/fhir+json');
    return res.status(HttpStatus.OK).json(bundle);
  }

  @Get(':resourceType/:id')
  @ApiOperation({
    summary: 'Get Single FHIR Resource',
    description:
      'Exports a single consented clinical record as standard FHIR R4 JSON (Patient, Encounter, Observation, Condition, DocumentReference).',
  })
  @ApiParam({ name: 'resourceType', description: 'FHIR Resource Type', example: 'Observation' })
  @ApiParam({ name: 'id', description: 'Resource UUID' })
  @ApiResponse({ status: 200, description: 'Standard FHIR R4 JSON Resource' })
  @ApiResponse({ status: 403, description: 'Forbidden - No active consent' })
  @ApiResponse({ status: 404, description: 'Resource not found' })
  async getSingleResource(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resourceType') resourceType: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const resource = await this.fhirService.exportSingleFhirResource(user, resourceType, id);
    res.setHeader('Content-Type', 'application/fhir+json');
    return res.status(HttpStatus.OK).json(resource);
  }

  @Post('patients/:id/sync')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Synchronize Consented Patient to HAPI FHIR',
    description:
      'Exports consented patient records and publishes them to the remote HAPI FHIR server, auditing the sync in fhir_resources.',
  })
  @ApiParam({ name: 'id', description: 'Patient UUID' })
  @ApiQuery({
    name: 'organizationId',
    required: false,
    description: 'Originating Organization UUID',
  })
  @ApiResponse({ status: 200, description: 'Sync summary with count of published resources' })
  @ApiResponse({ status: 403, description: 'Forbidden - No active consent' })
  async syncPatientToHapi(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Query() query: SyncPatientQueryDto,
  ) {
    const orgId = query.organizationId || SYSTEM_ORGANIZATION_ID;
    return this.fhirService.syncPatientToHapiFhir(user, patientId, orgId);
  }
}
