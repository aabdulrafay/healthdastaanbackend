import { FeatureFlagsGuard, RequireFeatureFlag } from '../feature-flags';
import { PaginationQueryDto } from 'src/common/dto/pagination.dto';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
  HttpStatus,
  HttpCode,
  ParseUUIDPipe,
  ParseEnumPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
  ApiParam,
  ApiProperty,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { PhrService } from './phr.service';
import { QueryTimelineDto, TimelinePageDto } from './dto/timeline.dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { RequireCapability } from 'src/common/decorators/require-capability.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { PractitionerCapabilityGuard } from 'src/common/guards/practitioner-capability.guard';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';
import { ClinicalFileUploadInterceptor } from './upload.interceptor';
import { envelope } from 'src/common/utils/envelope.util';
import { pipeSecureDocumentResponse } from 'src/common/utils/document-stream.util';
import {
  CorrectableRecordType,
  CreateRecordCorrectionDto,
  ReviewRecordCorrectionDto,
} from './dto/record-correction.dto';

class PhrEnvelopeResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ example: {} })
  data: Record<string, any>;

  @ApiProperty({ example: '8f2c3d52-6c19-4b68-8097-3532cf2b6389' })
  requestId: string;
}

class PhrListEnvelopeResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ example: [], type: 'array', items: { type: 'object' } })
  data: Record<string, any>[];

  @ApiProperty({ example: { page: 1, limit: 20, total: 1, totalPages: 1 } })
  meta: Record<string, any>;

  @ApiProperty({ example: '8f2c3d52-6c19-4b68-8097-3532cf2b6389' })
  requestId: string;
}

import {
  UpdatePatientProfileDto,
  CreateIdentifierDto,
  CreateEncounterDto,
  UpdateEncounterDto,
  CreateObservationDto,
  UpdateObservationDto,
  CreateConditionDto,
  UpdateConditionDto,
  CreateMedicationRequestDto,
  UpdateMedicationRequestDto,
  CreateMedicationStatementDto,
  UpdateMedicationStatementDto,
  CreateMedicationDoseLogDto,
  CreateAllergyDto,
  UpdateAllergyDto,
  CreateDocumentDto,
  UpdateDocumentDto,
  CreateContactDto,
  UpdateContactDto,
  QueryEncountersDto,
  QueryObservationsDto,
  QueryConditionsDto,
  QueryMedicationRequestsDto,
  QueryMedicationStatementsDto,
  QueryAllergiesDto,
  QueryDocumentsDto,
} from './dto';

@ApiTags('Personal Health Record (PHR)')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('patient')
@Controller('phr')
export class PhrController {
  constructor(private readonly phrService: PhrService) {}

  private envelope<T>(data: T, req: Request) {
    return envelope(data, req);
  }

  // ============================================================================
  // 1. PATIENT PROFILE & IDENTIFIERS
  // ============================================================================

  @Get('me')
  @Roles('patient')
  @ApiOperation({
    summary: 'Get current authenticated patient demographic profile and identifiers',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Patient demographic profile returned' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Patient profile not found for this user account',
    type: ErrorResponseDto,
  })
  async getProfile(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.phrService.getProfile(user);
    return this.envelope(data, req);
  }

  @Get('me/timeline')
  @Roles('patient')
  @ApiOperation({ summary: 'List the current patient?s clinical timeline' })
  @ApiResponse({ status: HttpStatus.OK, type: TimelinePageDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid timeline filters', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, type: ErrorResponseDto })
  async getTimeline(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryTimelineDto,
    @Req() req: Request,
  ) {
    const page = await this.phrService.getTimeline(user, query);
    return this.envelope(page, req);
  }

  @Patch('me')
  @Roles('patient')
  @ApiOperation({ summary: 'Update patient demographic profile (name, dob, gender, bloodType)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Demographic profile updated successfully' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Identity fields are locked; submit a change request', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePatientProfileDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateProfile(user, dto);
    return this.envelope(data, req);
  }

  @Post('me/identifiers')
  @Roles('patient')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a new patient identifier (CNIC, MRN, Passport, etc.)' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Identifier linked to patient record', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async addIdentifier(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateIdentifierDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.addIdentifier(user, dto);
    return this.envelope(data, req);
  }

  @Get('me/identifiers')
  @Roles('patient')
  @ApiOperation({ summary: 'List all identifiers registered for the current patient' })
  @ApiResponse({ status: HttpStatus.OK, description: 'List of patient identifiers', type: PhrListEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async listIdentifiers(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.phrService.listIdentifiers(user);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 2. ENCOUNTERS
  // ============================================================================

  @Post('encounters')
  @RequireCapability('clinical_notes')
  @UseGuards(PractitionerCapabilityGuard)
  @Roles('practitioner', 'org_staff')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Record a new clinical encounter (clinician/organization only; patients receive 403)',
  })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Encounter record created' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Patients cannot create clinical encounters (practitioner or org_staff required)',
    type: ErrorResponseDto,
  })
  async createEncounter(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEncounterDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createEncounter(user, dto);
    return this.envelope(data, req);
  }

  @Get('encounters')
  @Roles('patient')
  @ApiOperation({
    summary: 'List encounters for the authenticated patient (paginated, date & status filtered)',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of encounters', type: PhrListEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async listEncounters(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryEncountersDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listEncounters(user, query);
    return this.envelope(data, req);
  }

  @Get('encounters/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'Encounter UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({
    summary: 'Get single encounter dossier with linked vitals, conditions, and documents',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Encounter details returned', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Encounter not found or unauthorized', type: ErrorResponseDto })
  async getEncounter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getEncounter(user, id);
    return this.envelope(data, req);
  }

  @Patch('encounters/:id')
  @RequireCapability('clinical_notes')
  @UseGuards(PractitionerCapabilityGuard)
  @Roles('practitioner', 'org_staff')
  @ApiOperation({
    summary: 'Update clinical encounter status, period, or reason (clinician/organization only; patients receive 403)',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Encounter updated' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Patients cannot modify clinical encounters (practitioner or org_staff required)',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Encounter not found', type: ErrorResponseDto })
  async updateEncounter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEncounterDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateEncounter(user, id, dto);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 3. OBSERVATIONS (Vitals & Labs)
  // ============================================================================

  @Post('observations')
  @Roles('patient')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Record a vital sign, lab observation, or multi-component measurement' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Observation recorded', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async createObservation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateObservationDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createObservation(user, dto);
    return this.envelope(data, req);
  }

  @Get('observations')
  @Roles('patient')
  @ApiOperation({
    summary: 'List observations (vitals/labs) with LOINC code, category, and date range filters',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of active observations', type: PhrListEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async listObservations(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryObservationsDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listObservations(user, query);
    return this.envelope(data, req);
  }

  @Get('observations/latest')
  @Roles('patient')
  @ApiOperation({
    summary: 'Get the latest active observation for each supported vital sign',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Latest vitals map and list', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async getLatestVitals(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getLatestVitals(user);
    return this.envelope(data, req);
  }

  @Get('observations/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'Observation UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({ summary: 'Get details of a specific clinical observation' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Observation details', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Observation not found or inactive', type: ErrorResponseDto })
  async getObservation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getObservation(user, id);
    return this.envelope(data, req);
  }

  @Patch('observations/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'Observation UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({ summary: 'Update or soft-delete an observation (set isActive=false to archive)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Observation updated', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Observation not found', type: ErrorResponseDto })
  async updateObservation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateObservationDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateObservation(user, id, dto);
    return this.envelope(data, req);
  }

  @Post('records/:recordType/:id/correction-requests')
  @Roles('patient')
  @ApiOperation({ summary: 'Request a correction from the provider who authored a record' })
  @ApiParam({ name: 'recordType', enum: CorrectableRecordType })
  @ApiResponse({ status: 201, type: PhrEnvelopeResponseDto })
  async requestRecordCorrection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('recordType', new ParseEnumPipe(CorrectableRecordType)) recordType: CorrectableRecordType,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRecordCorrectionDto,
    @Req() req: Request,
  ) {
    return this.envelope(await this.phrService.requestRecordCorrection(user, recordType, id, dto), req);
  }

  @Get('record-correction-requests')
  @Roles('patient', 'practitioner', 'org_staff')
  @ApiOperation({ summary: 'List own correction requests or view the provider correction inbox' })
  @ApiResponse({ status: 200, type: PhrEnvelopeResponseDto })
  async listRecordCorrections(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
    @Req() req: Request,
  ) {
    return this.envelope(await this.phrService.listRecordCorrections(user, query), req);
  }

  @Patch('record-correction-requests/:id')
  @Roles('practitioner', 'org_staff')
  @ApiOperation({ summary: 'Amend a record or decline its correction request as the author' })
  @ApiResponse({ status: 200, type: PhrEnvelopeResponseDto })
  async reviewRecordCorrection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewRecordCorrectionDto,
    @Req() req: Request,
  ) {
    return this.envelope(await this.phrService.reviewRecordCorrection(user, id, dto), req);
  }

  @Get('records/:recordType/:id/history')
  @Roles('patient', 'practitioner', 'org_staff')
  @ApiOperation({
    summary: 'Get record version history for the owner or a clinician with active category consent',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Record history', type: PhrListEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Ownership or consent required', type: ErrorResponseDto })
  async getRecordHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('recordType') recordType: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getRecordHistory(user, recordType, id, query);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 4. CONDITIONS (Diagnoses & Problem Lists)
  // ============================================================================

  @Post('conditions')
  @Roles('patient')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Record a clinical diagnosis or problem list item (ICD-10 / SNOMED)' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Condition recorded', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async createCondition(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateConditionDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createCondition(user, dto);
    return this.envelope(data, req);
  }

  @Get('conditions')
  @Roles('patient')
  @ApiOperation({ summary: 'List clinical conditions and active diagnoses for the patient' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of conditions', type: PhrListEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async listConditions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryConditionsDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listConditions(user, query);
    return this.envelope(data, req);
  }

  @Get('conditions/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'Condition UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({ summary: 'Get details of a specific clinical condition' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Condition details', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Condition not found', type: ErrorResponseDto })
  async getCondition(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getCondition(user, id);
    return this.envelope(data, req);
  }

  @Patch('conditions/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'Condition UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({
    summary: 'Update clinical status, abatement date, or verification of a condition',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Condition updated', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Condition not found', type: ErrorResponseDto })
  async updateCondition(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateConditionDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateCondition(user, id, dto);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 5. MEDICATION REQUESTS (Prescribed)
  // ============================================================================

  @Post('medication-requests')
  @RequireCapability('prescribe')
  @UseGuards(PractitionerCapabilityGuard)
  @Roles('practitioner', 'org_staff')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Create a clinician-authored prescription (practitioner/org_staff only; patients must use medication-statements)',
  })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Medication request created' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Patients cannot create medication requests (use medication-statements instead)',
    type: ErrorResponseDto,
  })
  async createMedicationRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMedicationRequestDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createMedicationRequest(user, dto);
    return this.envelope(data, req);
  }

  @Get('medication-requests')
  @Roles('patient')
  @ApiOperation({ summary: 'List prescribed medication requests (active, completed, stopped)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of medication requests', type: PhrListEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async listMedicationRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryMedicationRequestsDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listMedicationRequests(user, query);
    return this.envelope(data, req);
  }

  @Get('medication-requests/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'MedicationRequest UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({ summary: 'Get details of a specific prescription' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Medication request details', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Medication request not found', type: ErrorResponseDto })
  async getMedicationRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getMedicationRequest(user, id);
    return this.envelope(data, req);
  }

  @Patch('medication-requests/:id')
  @RequireCapability('prescribe')
  @UseGuards(PractitionerCapabilityGuard)
  @Roles('practitioner', 'org_staff')
  @ApiOperation({
    summary: 'Update prescription status (clinician/organization only)',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Medication request updated' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Patients cannot modify medication requests',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Medication request not found', type: ErrorResponseDto })
  async updateMedicationRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMedicationRequestDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateMedicationRequest(user, id, dto);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 6. MEDICATION STATEMENTS (Patient-Reported)
  // ============================================================================

  @Post('medication-statements')
  @Roles('patient')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Log a patient-reported medication statement or OTC adherence record' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Medication statement recorded', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async createMedicationStatement(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMedicationStatementDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createMedicationStatement(user, dto);
    return this.envelope(data, req);
  }

  @Get('medication-statements')
  @Roles('patient')
  @ApiOperation({ summary: 'List patient-reported medication statements' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of medication statements', type: PhrListEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async listMedicationStatements(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryMedicationStatementsDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listMedicationStatements(user, query);
    return this.envelope(data, req);
  }

  @Get('medication-statements/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'MedicationStatement UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({ summary: 'Get details of a specific medication statement' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Medication statement details', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Medication statement not found', type: ErrorResponseDto })
  async getMedicationStatement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getMedicationStatement(user, id);
    return this.envelope(data, req);
  }

  @Patch('medication-statements/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'MedicationStatement UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({ summary: 'Update patient-reported medication statement status or dosage' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Medication statement updated', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Medication statement not found', type: ErrorResponseDto })
  async updateMedicationStatement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMedicationStatementDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateMedicationStatement(user, id, dto);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 7. ALLERGY INTOLERANCES
  // ============================================================================

  @Post('allergies')
  @Roles('patient')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Record a clinical allergy or adverse reaction intolerance' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Allergy record created', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async createAllergy(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAllergyDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createAllergy(user, dto);
    return this.envelope(data, req);
  }

  @Get('allergies')
  @Roles('patient')
  @ApiOperation({ summary: 'List allergy intolerances recorded for the patient' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of allergies', type: PhrListEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async listAllergies(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryAllergiesDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listAllergies(user, query);
    return this.envelope(data, req);
  }

  @Get('allergies/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'AllergyIntolerance UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({ summary: 'Get details of a specific allergy intolerance' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Allergy details', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Allergy record not found', type: ErrorResponseDto })
  async getAllergy(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getAllergy(user, id);
    return this.envelope(data, req);
  }

  @Patch('allergies/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'AllergyIntolerance UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({ summary: 'Update clinical status or severity of an allergy intolerance' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Allergy record updated', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Allergy record not found', type: ErrorResponseDto })
  async updateAllergy(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAllergyDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateAllergy(user, id, dto);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 8. DOCUMENT REFERENCES (Upload & Management)
  // ============================================================================

  @Post('documents')
  @UseGuards(FeatureFlagsGuard)
  @RequireFeatureFlag('phr.document_upload')
  @Roles('patient')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('file'), ClinicalFileUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload a clinical document (PDF, JPEG, PNG) to Cloudflare R2 / S3 storage',
    description:
      'Validates file magic bytes, MIME whitelist, 5MB limit, and uploads with SHA-256 integrity checksum.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'docType'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Document file (PDF, JPEG, PNG <= 5MB)',
        },
        docType: {
          type: 'string',
          enum: ['lab_report', 'prescription', 'imaging', 'discharge_summary', 'other'],
        },
        description: { type: 'string', example: 'CBC Blood Test Report' },
        encounterId: { type: 'string', format: 'uuid' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Document uploaded and reference created',
    type: PhrEnvelopeResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid file signature or MIME type',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async uploadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateDocumentDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.uploadDocument(user, file, dto);
    return this.envelope(data, req);
  }

  @Get('documents')
  @Roles('patient')
  @ApiOperation({
    summary: 'List clinical document references (lab reports, prescriptions, imaging)',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of document references', type: PhrListEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async listDocuments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryDocumentsDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listDocuments(user, query);
    return this.envelope(data, req);
  }

  @Get('documents/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'DocumentReference UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({
    summary: 'Get metadata and download information for a specific document reference',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Document reference dossier', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Document reference not found', type: ErrorResponseDto })
  async getDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getDocument(user, id);
    return this.envelope(data, req);
  }

  @Get(['documents/:id/download', 'me/documents/:id/download'])
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'DocumentReference UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({
    summary: 'Stream clinical document binary via authenticated backend proxy',
  })
  @ApiProduces('application/pdf', 'image/jpeg', 'image/png')
  @ApiResponse({ status: HttpStatus.OK, description: 'Document binary stream' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Document or binary not found', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.SERVICE_UNAVAILABLE, description: 'Object storage unavailable', type: ErrorResponseDto })
  async downloadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('disposition') disposition: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const file = await this.phrService.downloadDocument(user, id, req.ip);
    pipeSecureDocumentResponse(res, file, disposition);
  }

  @Patch('documents/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'DocumentReference UUID', example: 'a0000000-0000-4000-8000-000000000001' })
  @ApiOperation({
    summary: 'Update document description or lifecycle status (e.g. mark superseded)',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Document reference updated', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Document reference not found', type: ErrorResponseDto })
  async updateDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateDocument(user, id, dto);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 9. EMERGENCY CONTACTS (UC-12)
  // ============================================================================

  @Get('me/contacts')
  @Roles('patient')
  @ApiOperation({ summary: 'List emergency contacts for authenticated patient' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Emergency contacts returned', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async listContacts(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.phrService.listContacts(user);
    return this.envelope(data, req);
  }

  @Post('me/contacts')
  @Roles('patient')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add an emergency contact for authenticated patient' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Emergency contact created', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error (e.g. invalid phone)', type: ErrorResponseDto })
  async createContact(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateContactDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createContact(user, dto);
    return this.envelope(data, req);
  }

  @Patch('me/contacts/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'Contact UUID' })
  @ApiOperation({ summary: 'Update an emergency contact owned by authenticated patient' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Emergency contact updated', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Contact not found', type: ErrorResponseDto })
  async updateContact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateContactDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateContact(user, id, dto);
    return this.envelope(data, req);
  }

  @Delete('me/contacts/:id')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'Contact UUID' })
  @ApiOperation({ summary: 'Delete an emergency contact owned by authenticated patient' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Emergency contact deleted', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Contact not found', type: ErrorResponseDto })
  async deleteContact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.deleteContact(user, id);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 10. MEDICATION DOSE LOGS (FR-022)
  // ============================================================================

  @Post('me/medication-statements/:id/doses')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'MedicationStatement UUID' })
  @ApiOperation({ summary: 'Log a medication dose (taken, missed, or skipped) for a medication statement' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Dose log created', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Medication statement not found', type: ErrorResponseDto })
  async logMedicationDose(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateMedicationDoseLogDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.logMedicationDose(user, id, dto);
    return this.envelope(data, req);
  }

  @Get('me/medication-statements/:id/doses')
  @Roles('patient')
  @ApiParam({ name: 'id', description: 'MedicationStatement UUID' })
  @ApiOperation({ summary: 'List medication dose logs and 7-day / 30-day adherence summary' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Dose logs and adherence summary returned', type: PhrEnvelopeResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Medication statement not found', type: ErrorResponseDto })
  async listMedicationDoseLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listMedicationDoseLogs(user, id, query);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 11. EMERGENCY ICE CARD (FR-014)
  // ============================================================================

  @Get('me/ice-card')
  @Roles('patient')
  @ApiOperation({ summary: 'Get patient Emergency ICE Card summary and section visibility settings' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Emergency ICE Card returned', type: PhrEnvelopeResponseDto })
  async getIceCard(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.phrService.getIceCard(user);
    return this.envelope(data, req);
  }

  @Patch('me/ice-card')
  @Roles('patient')
  @ApiOperation({ summary: 'Update patient Emergency ICE Card section visibility settings' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Emergency ICE Card updated', type: PhrEnvelopeResponseDto })
  async updateIceCardConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      bloodGroup?: boolean;
      allergies?: boolean;
      conditions?: boolean;
      medications?: boolean;
      contacts?: boolean;
    },
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateIceCardConfig(user, body);
    return this.envelope(data, req);
  }
}
