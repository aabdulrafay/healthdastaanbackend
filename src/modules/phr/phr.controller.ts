import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
  HttpStatus,
  HttpCode,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import { PhrService } from './phr.service';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ClinicalFileUploadInterceptor } from './upload.interceptor';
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
  CreateAllergyDto,
  UpdateAllergyDto,
  CreateDocumentDto,
  UpdateDocumentDto,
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
@UseGuards(JwtAuthGuard)
@Controller('phr')
export class PhrController {
  constructor(private readonly phrService: PhrService) {}

  private envelope<T>(data: T, req: Request) {
    const isPaginated = data && typeof data === 'object' && 'items' in data && 'meta' in data;
    const requestId =
      (req as any)?.requestId ||
      (req?.headers?.['x-request-id'] as string) ||
      (req as any)?.id ||
      'unknown';

    if (isPaginated) {
      const p = data as any;
      return {
        success: true,
        data: p.items,
        meta: p.meta,
        requestId,
      };
    }

    return {
      success: true,
      data,
      requestId,
    };
  }

  // ============================================================================
  // 1. PATIENT PROFILE & IDENTIFIERS
  // ============================================================================

  @Get('me')
  @ApiOperation({ summary: 'Get current authenticated patient demographic profile and identifiers' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Patient demographic profile returned' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Patient profile not found for this user account' })
  async getProfile(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.phrService.getProfile(user);
    return this.envelope(data, req);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update patient demographic profile (name, dob, gender, bloodType)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Demographic profile updated successfully' })
  async updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePatientProfileDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateProfile(user, dto);
    return this.envelope(data, req);
  }

  @Post('me/identifiers')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a new patient identifier (CNIC, MRN, Passport, etc.)' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Identifier linked to patient record' })
  async addIdentifier(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateIdentifierDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.addIdentifier(user, dto);
    return this.envelope(data, req);
  }

  @Get('me/identifiers')
  @ApiOperation({ summary: 'List all identifiers registered for the current patient' })
  @ApiResponse({ status: HttpStatus.OK, description: 'List of patient identifiers' })
  async listIdentifiers(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.phrService.listIdentifiers(user);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 2. ENCOUNTERS
  // ============================================================================

  @Post('encounters')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Record a new clinical encounter (ambulatory, virtual, or inpatient)' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Encounter record created' })
  async createEncounter(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEncounterDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createEncounter(user, dto);
    return this.envelope(data, req);
  }

  @Get('encounters')
  @ApiOperation({ summary: 'List encounters for the authenticated patient (paginated, date & status filtered)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of encounters' })
  async listEncounters(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryEncountersDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listEncounters(user, query);
    return this.envelope(data, req);
  }

  @Get('encounters/:id')
  @ApiOperation({ summary: 'Get single encounter dossier with linked vitals, conditions, and documents' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Encounter details returned' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Encounter not found or unauthorized' })
  async getEncounter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getEncounter(user, id);
    return this.envelope(data, req);
  }

  @Patch('encounters/:id')
  @ApiOperation({ summary: 'Update clinical encounter status, period, or reason' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Encounter updated' })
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
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Record a vital sign, lab observation, or multi-component measurement' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Observation recorded' })
  async createObservation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateObservationDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createObservation(user, dto);
    return this.envelope(data, req);
  }

  @Get('observations')
  @ApiOperation({ summary: 'List observations (vitals/labs) with LOINC code, category, and date range filters' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of active observations' })
  async listObservations(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryObservationsDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listObservations(user, query);
    return this.envelope(data, req);
  }

  @Get('observations/:id')
  @ApiOperation({ summary: 'Get details of a specific clinical observation' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Observation details' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Observation not found or inactive' })
  async getObservation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getObservation(user, id);
    return this.envelope(data, req);
  }

  @Patch('observations/:id')
  @ApiOperation({ summary: 'Update or soft-delete an observation (set isActive=false to archive)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Observation updated' })
  async updateObservation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateObservationDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateObservation(user, id, dto);
    return this.envelope(data, req);
  }

  // ============================================================================
  // 4. CONDITIONS (Diagnoses & Problem Lists)
  // ============================================================================

  @Post('conditions')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Record a clinical diagnosis or problem list item (ICD-10 / SNOMED)' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Condition recorded' })
  async createCondition(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateConditionDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createCondition(user, dto);
    return this.envelope(data, req);
  }

  @Get('conditions')
  @ApiOperation({ summary: 'List clinical conditions and active diagnoses for the patient' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of conditions' })
  async listConditions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryConditionsDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listConditions(user, query);
    return this.envelope(data, req);
  }

  @Get('conditions/:id')
  @ApiOperation({ summary: 'Get details of a specific clinical condition' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Condition details' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Condition not found' })
  async getCondition(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getCondition(user, id);
    return this.envelope(data, req);
  }

  @Patch('conditions/:id')
  @ApiOperation({ summary: 'Update clinical status, abatement date, or verification of a condition' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Condition updated' })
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
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a clinician-authored prescription / medication request' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Medication request created' })
  async createMedicationRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMedicationRequestDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createMedicationRequest(user, dto);
    return this.envelope(data, req);
  }

  @Get('medication-requests')
  @ApiOperation({ summary: 'List prescribed medication requests (active, completed, stopped)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of medication requests' })
  async listMedicationRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryMedicationRequestsDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listMedicationRequests(user, query);
    return this.envelope(data, req);
  }

  @Get('medication-requests/:id')
  @ApiOperation({ summary: 'Get details of a specific prescription' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Medication request details' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Medication request not found' })
  async getMedicationRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getMedicationRequest(user, id);
    return this.envelope(data, req);
  }

  @Patch('medication-requests/:id')
  @ApiOperation({ summary: 'Update prescription status (e.g. mark completed, cancelled, stopped)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Medication request updated' })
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
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Log a patient-reported medication statement or OTC adherence record' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Medication statement recorded' })
  async createMedicationStatement(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMedicationStatementDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createMedicationStatement(user, dto);
    return this.envelope(data, req);
  }

  @Get('medication-statements')
  @ApiOperation({ summary: 'List patient-reported medication statements' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of medication statements' })
  async listMedicationStatements(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryMedicationStatementsDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listMedicationStatements(user, query);
    return this.envelope(data, req);
  }

  @Get('medication-statements/:id')
  @ApiOperation({ summary: 'Get details of a specific medication statement' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Medication statement details' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Medication statement not found' })
  async getMedicationStatement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getMedicationStatement(user, id);
    return this.envelope(data, req);
  }

  @Patch('medication-statements/:id')
  @ApiOperation({ summary: 'Update patient-reported medication statement status or dosage' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Medication statement updated' })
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
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Record a clinical allergy or adverse reaction intolerance' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Allergy record created' })
  async createAllergy(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAllergyDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.createAllergy(user, dto);
    return this.envelope(data, req);
  }

  @Get('allergies')
  @ApiOperation({ summary: 'List allergy intolerances recorded for the patient' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of allergies' })
  async listAllergies(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryAllergiesDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listAllergies(user, query);
    return this.envelope(data, req);
  }

  @Get('allergies/:id')
  @ApiOperation({ summary: 'Get details of a specific allergy intolerance' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Allergy details' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Allergy record not found' })
  async getAllergy(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getAllergy(user, id);
    return this.envelope(data, req);
  }

  @Patch('allergies/:id')
  @ApiOperation({ summary: 'Update clinical status or severity of an allergy intolerance' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Allergy record updated' })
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
        file: { type: 'string', format: 'binary', description: 'Document file (PDF, JPEG, PNG <= 5MB)' },
        docType: { type: 'string', enum: ['lab_report', 'prescription', 'imaging', 'discharge_summary', 'other'] },
        description: { type: 'string', example: 'CBC Blood Test Report' },
        encounterId: { type: 'string', format: 'uuid' },
        organizationId: { type: 'string', format: 'uuid' },
      },
    },
  })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Document uploaded and reference created' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid file signature or MIME type' })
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
  @ApiOperation({ summary: 'List clinical document references (lab reports, prescriptions, imaging)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Paginated list of document references' })
  async listDocuments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryDocumentsDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.listDocuments(user, query);
    return this.envelope(data, req);
  }

  @Get('documents/:id')
  @ApiOperation({ summary: 'Get metadata and download information for a specific document reference' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Document reference dossier' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Document reference not found' })
  async getDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.phrService.getDocument(user, id);
    return this.envelope(data, req);
  }

  @Patch('documents/:id')
  @ApiOperation({ summary: 'Update document description or lifecycle status (e.g. mark superseded)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Document reference updated' })
  async updateDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentDto,
    @Req() req: Request,
  ) {
    const data = await this.phrService.updateDocument(user, id, dto);
    return this.envelope(data, req);
  }
}
