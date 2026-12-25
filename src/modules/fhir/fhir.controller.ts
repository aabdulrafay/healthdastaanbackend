import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
  HttpStatus,
  ParseUUIDPipe,
  Res,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { Response } from 'express';
import { FhirService } from './fhir.service';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { ScopesGuard } from 'src/common/guards/scopes.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { RequireScopes } from 'src/common/decorators/require-scopes.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';

@ApiTags('FHIR Interoperability (HL7 FHIR R4)')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, ScopesGuard)
@Controller('fhir')
export class FhirController {
  constructor(private readonly fhirService: FhirService) {}

  @Get('health')
  @Roles('admin')
  @ApiOperation({
    summary: 'Check HAPI FHIR Server Health (Admin only)',
    description:
      'Probes connectivity and latency against the live HAPI FHIR server. Restricted to admin roles.',
  })
  @ApiResponse({ status: 200, description: 'HAPI FHIR connection status and latency' })
  @ApiResponse({ status: 403, description: 'Admin role required', type: ErrorResponseDto })
  async checkHealth() {
    return this.fhirService.checkHapiFhirHealth();
  }

  @Get('me/\\$everything')
  @Roles('patient')
  @ApiOperation({
    summary: 'Export authenticated patient own FHIR R4 Bundle ($everything)',
    description:
      'Generates a complete HL7 FHIR R4 Bundle for the authenticated patient (including Patient.contact from patient_contacts).',
  })
  @ApiResponse({
    status: 200,
    description: 'FHIR R4 Bundle containing Patient and all own clinical resources',
  })
  @ApiResponse({ status: 403, description: 'Patient role required', type: ErrorResponseDto })
  async exportMyBundle(
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const bundle = await this.fhirService.exportMyFhirBundle(user);
    res.setHeader('Content-Type', 'application/fhir+json');
    return res.status(HttpStatus.OK).json(bundle);
  }

  @Get('patients/:id/\\$everything')
  @Roles('practitioner', 'org_staff', 'api_client')
  @RequireScopes('fhir:read')
  @ApiOperation({
    summary: 'Export Consented Patient Record ($everything)',
    description:
      'Generates a standard HL7 FHIR R4 collection Bundle containing only consented clinical records (purpose=treatment, accessType=read) for the specified patient.',
  })
  @ApiParam({ name: 'id', description: 'Patient UUID' })
  @ApiResponse({
    status: 200,
    description: 'FHIR R4 Bundle containing Patient and consented clinical resources',
  })
  @ApiResponse({ status: 403, description: 'Forbidden - No active read consent granted', type: ErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Patient not found', type: ErrorResponseDto })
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
  @Roles('patient', 'practitioner', 'org_staff', 'api_client')
  @RequireScopes('fhir:read')
  @ApiOperation({
    summary: 'Get Single FHIR Resource',
    description:
      'Exports a single consented clinical record as standard FHIR R4 JSON (Patient, Observation, Condition, AllergyIntolerance, MedicationStatement, MedicationRequest, Encounter, DocumentReference).',
  })
  @ApiParam({ name: 'resourceType', description: 'FHIR Resource Type', example: 'Observation' })
  @ApiParam({ name: 'id', description: 'Resource UUID' })
  @ApiResponse({ status: 200, description: 'Standard FHIR R4 JSON Resource' })
  @ApiResponse({ status: 403, description: 'Forbidden - No active read consent', type: ErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Resource not found or unsupported type', type: ErrorResponseDto })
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

  @Post(':resourceType')
  @Roles('api_client', 'org_staff', 'practitioner')
  @RequireScopes('fhir:write')
  @ApiOperation({
    summary: 'Ingest a FHIR R4 clinical resource (Observation, Condition, AllergyIntolerance, MedicationStatement, DocumentReference)',
  })
  @ApiParam({ name: 'resourceType', description: 'FHIR Resource Type', example: 'Observation' })
  @ApiResponse({ status: 201, description: 'FHIR R4 Resource persisted and queued for HAPI sync' })
  @ApiResponse({ status: 400, description: 'OperationOutcome validation error' })
  @ApiResponse({ status: 403, description: 'OperationOutcome missing consent or scope' })
  async ingestResource(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resourceType') resourceType: string,
    @Body() payload: Record<string, any>,
    @Res() res: Response,
  ) {
    const created = await this.fhirService.ingestFhirResource(user, resourceType, payload);
    res.setHeader('Content-Type', 'application/fhir+json');
    return res.status(HttpStatus.CREATED).json(created);
  }
}
