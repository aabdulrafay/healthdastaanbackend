import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiProduces, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { SharedService } from './shared.service';
import { SharedCreateConditionDto, SharedCreateObservationDto } from './dto/shared.dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { ProfileCompletionGuard } from 'src/common/guards/profile-completion.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';
import { envelope } from 'src/common/utils/envelope.util';
import { PaginationQueryDto } from 'src/common/dto/pagination.dto';
import { pipeSecureDocumentResponse } from 'src/common/utils/document-stream.util';
import { RequireCompleteProfile } from 'src/common/decorators/require-complete-profile.decorator';
import { RequireCapability } from 'src/common/decorators/require-capability.decorator';
import { PractitionerCapabilityGuard } from 'src/common/guards/practitioner-capability.guard';

@ApiTags('Shared Clinical Access (Consent-Gated)')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, ProfileCompletionGuard)
@Roles('practitioner', 'org_staff')
@RequireCompleteProfile(['practitioner', 'org_staff'])
@Controller('shared')
export class SharedController {
  constructor(private readonly sharedService: SharedService) {}

  @Get('patients')
  @ApiOperation({
    summary: 'List patients who granted active consent (any access type) to caller or their org',
  })
  @ApiResponse({ status: 200, description: 'Minimal identity + consent scope list' })
  @ApiResponse({ status: 403, description: 'Forbidden', type: ErrorResponseDto })
  async listSharedPatients(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedPatients(user, query);
    return envelope(data, req);
  }

  @Get('patients/:patientId/summary')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({ summary: 'Get consented clinical summary (allergies, conditions, meds, vitals)' })
  @ApiResponse({ status: 200, description: 'Consented patient summary' })
  @ApiResponse({ status: 403, description: 'Active read consent required', type: ErrorResponseDto })
  async getSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.getSharedSummary(user, patientId);
    return envelope(data, req);
  }

  @Get('patients/:patientId/observations')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({ summary: 'List shared observations (vitals/labs) under active read consent' })
  async listObservations(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: PaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedObservations(user, patientId, query);
    return envelope(data, req);
  }

  @Get('patients/:patientId/conditions')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({ summary: 'List shared conditions under active read consent' })
  async listConditions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: PaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedConditions(user, patientId, query);
    return envelope(data, req);
  }

  @Get('patients/:patientId/allergies')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({ summary: 'List shared allergies under active read consent' })
  async listAllergies(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: PaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedAllergies(user, patientId, query);
    return envelope(data, req);
  }

  @Get('patients/:patientId/medications')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({ summary: 'List shared medications under active read consent' })
  async listMedications(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: PaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedMedications(user, patientId, query);
    return envelope(data, req);
  }

  @Get('patients/:patientId/documents')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({ summary: 'List shared documents under active read consent' })
  async listDocuments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: PaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedDocuments(user, patientId, query);
    return envelope(data, req);
  }

  @Get('patients/:patientId/documents/:documentId/download')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiParam({ name: 'documentId', description: 'DocumentReference UUID' })
  @ApiOperation({ summary: 'Stream a shared clinical document binary under active read consent' })
  @ApiProduces('application/pdf', 'image/jpeg', 'image/png')
  @ApiResponse({ status: HttpStatus.OK, description: 'Document binary stream' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Active read consent for documents is required', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Document or binary not found', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.SERVICE_UNAVAILABLE, description: 'Object storage unavailable', type: ErrorResponseDto })
  async downloadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Query('disposition') disposition: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const file = await this.sharedService.downloadSharedDocument(
      user,
      patientId,
      documentId,
      req.ip,
    );
    pipeSecureDocumentResponse(res, file, disposition);
  }

  @Post('patients/:patientId/observations')
  @RequireCapability('order_labs')
  @UseGuards(PractitionerCapabilityGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({
    summary: 'Submit an observation (e.g. lab result) under organization write consent',
  })
  @ApiResponse({ status: 201, description: 'Record created and queued for FHIR sync' })
  @ApiResponse({ status: 403, description: 'Active organization write consent required', type: ErrorResponseDto })
  async createObservation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body() dto: SharedCreateObservationDto,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.createSharedObservation(user, patientId, dto);
    return envelope(data, req);
  }

  @Post('patients/:patientId/conditions')
  @RequireCapability('diagnose')
  @UseGuards(PractitionerCapabilityGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({
    summary: 'Submit a confirmed condition/diagnosis under organization write consent',
  })
  @ApiResponse({ status: 201, description: 'Condition created and queued for FHIR sync' })
  @ApiResponse({ status: 403, description: 'Active organization write consent required', type: ErrorResponseDto })
  async createCondition(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body() dto: SharedCreateConditionDto,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.createSharedCondition(user, patientId, dto);
    return envelope(data, req);
  }

  @Post('patients/:patientId/documents')
  @UseInterceptors(FileInterceptor('file'))
  @HttpCode(HttpStatus.CREATED)
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({
    summary: 'Upload a clinical document for a patient under organization write consent (blocks front_desk)',
  })
  @ApiResponse({ status: 201, description: 'Document uploaded and queued for DocumentReference FHIR sync' })
  @ApiResponse({ status: 403, description: 'Active organization write consent for documents required', type: ErrorResponseDto })
  async uploadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { docType?: string; title?: string; description?: string },
    @Req() req: Request,
  ) {
    const data = await this.sharedService.createSharedDocument(user, patientId, file, body || {});
    return envelope(data, req);
  }
}
