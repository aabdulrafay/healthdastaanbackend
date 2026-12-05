import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Req,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { Request } from 'express';
import { SharedService } from './shared.service';
import { SharedCreateConditionDto, SharedCreateObservationDto } from './dto/shared.dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';
import { envelope } from 'src/common/utils/envelope.util';

@ApiTags('Shared Clinical Access (Consent-Gated)')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('practitioner', 'org_staff')
@Controller('shared')
export class SharedController {
  constructor(private readonly sharedService: SharedService) {}

  @Get('patients')
  @ApiOperation({
    summary: 'List patients who granted active consent (any access type) to caller or their org',
  })
  @ApiResponse({ status: 200, description: 'Minimal identity + consent scope list' })
  @ApiResponse({ status: 403, description: 'Forbidden', type: ErrorResponseDto })
  async listSharedPatients(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.sharedService.listSharedPatients(user);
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
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedObservations(user, patientId);
    return envelope(data, req);
  }

  @Get('patients/:patientId/conditions')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({ summary: 'List shared conditions under active read consent' })
  async listConditions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedConditions(user, patientId);
    return envelope(data, req);
  }

  @Get('patients/:patientId/allergies')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({ summary: 'List shared allergies under active read consent' })
  async listAllergies(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedAllergies(user, patientId);
    return envelope(data, req);
  }

  @Get('patients/:patientId/medications')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({ summary: 'List shared medications under active read consent' })
  async listMedications(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedMedications(user, patientId);
    return envelope(data, req);
  }

  @Get('patients/:patientId/documents')
  @ApiParam({ name: 'patientId', description: 'Patient UUID' })
  @ApiOperation({ summary: 'List shared documents under active read consent' })
  async listDocuments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Req() req: Request,
  ) {
    const data = await this.sharedService.listSharedDocuments(user, patientId);
    return envelope(data, req);
  }

  @Post('patients/:patientId/observations')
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
}
