import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  HttpCode,
  HttpStatus,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseUUIDPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { Request } from 'express';
import { PractitionersService } from './practitioners.service';
import { OrganizationsService } from '../organizations/organizations.service';
import {
  QueryDirectoryPractitionersDto,
  UpdatePractitionerProfileDto,
  CreateClinicDto,
} from './dto/practitioners.dto';
import {
  ALLOWED_PRACTITIONER_CREDENTIAL_DOC_TYPES,
  ResubmitPractitionerApplicationDto,
  UploadPractitionerCredentialDto,
} from './dto/practitioner-application.dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AllowApplicationSession } from 'src/common/decorators/allow-application-session.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ClinicalFileUploadInterceptor } from '../phr/upload.interceptor';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';
import { envelope } from 'src/common/utils/envelope.util';

@ApiTags('Practitioner Profile')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('practitioner')
@Controller('practitioners')
export class PractitionersController {
  constructor(
    private readonly practitionersService: PractitionersService,
    private readonly orgService: OrganizationsService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Get own approved practitioner profile' })
  @ApiResponse({ status: 200, description: 'Practitioner profile returned' })
  @ApiResponse({ status: 403, description: 'Approved practitioner role required', type: ErrorResponseDto })
  async getMe(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.practitionersService.getMyProfile(user);
    return envelope(data, req);
  }

  @Get('me/clinics')
  @ApiOperation({ summary: 'List clinics owned or affiliated by the authenticated practitioner' })
  async listMyClinics(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.practitionersService.listMyClinics(user);
    return envelope(data, req);
  }

  @Post('me/clinics')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new doctor-owned clinic' })
  async createClinic(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateClinicDto,
    @Req() req: Request,
  ) {
    const data = await this.practitionersService.createClinic(user, dto, req.ip);
    return envelope(data, req);
  }

  @Get('me/affiliations')
  @ApiOperation({ summary: 'List practitioner organization affiliations and request statuses (FR-044)' })
  async listMyAffiliations(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.orgService.listPractitionerAffiliations(user.id);
    return envelope(data, req);
  }

  @Post('me/affiliations')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Request to affiliate with a verified organization (FR-044)' })
  async requestAffiliation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { organizationId: string; specialtyCode?: string },
    @Req() req: Request,
  ) {
    const data = await this.orgService.requestPractitionerAffiliation(user.id, body, req.ip);
    return envelope(data, req);
  }

  @Post('me/affiliations/:roleId/leave')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Leave an organization affiliation (FR-044)' })
  async leaveAffiliation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roleId', new ParseUUIDPipe({ version: '4' })) roleId: string,
    @Req() req: Request,
  ) {
    const data = await this.orgService.leavePractitionerAffiliation(user.id, roleId, req.ip);
    return envelope(data, req);
  }

  @Patch('me')
  @AllowApplicationSession()
  @ApiOperation({
    summary: 'Update editable practitioner profile fields, including application details',
  })
  @ApiResponse({ status: 200, description: 'Practitioner profile updated' })
  @ApiResponse({
    status: 400,
    description: 'Validation error or attempt to modify locked verification fields',
    type: ErrorResponseDto,
  })
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePractitionerProfileDto,
    @Req() req: Request,
  ) {
    const data = await this.practitionersService.updateMyProfile(user, dto);
    return envelope(data, req);
  }

  // ============================================================================
  // Practitioner Application Session Endpoints (S2-05)
  // ============================================================================

  @Get('me/application')
  @AllowApplicationSession()
  @Roles('patient', 'practitioner')
  @ApiOperation({
    summary: 'Get practitioner application status, rejection reason, and uploaded credentials',
  })
  @ApiResponse({ status: 200, description: 'Practitioner application returned' })
  @ApiResponse({ status: 404, description: 'Application not found', type: ErrorResponseDto })
  async getMyApplication(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.practitionersService.getMyApplication(user);
    return envelope(data, req);
  }

  @Post('me/credentials')
  @AllowApplicationSession()
  @Roles('patient', 'practitioner')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('file'), ClinicalFileUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload a practitioner verification credential document (PDF, JPEG, PNG <= 5MB)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Credential file (PDF, JPEG, PNG <= 5MB)',
        },
        docType: {
          type: 'string',
          enum: [...ALLOWED_PRACTITIONER_CREDENTIAL_DOC_TYPES],
          default: 'pmdc_license',
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Credential document uploaded' })
  @ApiResponse({ status: 400, description: 'Validation error or invalid file', type: ErrorResponseDto })
  async uploadCredential(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadPractitionerCredentialDto,
    @Req() req: Request,
  ) {
    const data = await this.practitionersService.uploadMyCredential(user, file, dto, req.ip);
    return envelope(data, req);
  }

  @Delete('me/credentials/:id')
  @AllowApplicationSession()
  @Roles('patient', 'practitioner')
  @ApiParam({ name: 'id', description: 'Practitioner Credential UUID' })
  @ApiOperation({
    summary: 'Delete an uploaded practitioner credential (only allowed while pending review)',
  })
  @ApiResponse({ status: 200, description: 'Credential document deleted' })
  @ApiResponse({ status: 400, description: 'Credential is no longer pending', type: ErrorResponseDto })
  async deleteCredential(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.practitionersService.deleteMyCredential(user, id, req.ip);
    return envelope(data, req);
  }

  @Post('me/application/resubmit')
  @AllowApplicationSession()
  @Roles('patient', 'practitioner')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resubmit a rejected practitioner application after uploading replacement credentials',
  })
  @ApiResponse({ status: 200, description: 'Application resubmitted for review' })
  @ApiResponse({
    status: 400,
    description: 'Application not rejected or missing pending credential',
    type: ErrorResponseDto,
  })
  async resubmitApplication(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ResubmitPractitionerApplicationDto,
    @Req() req: Request,
  ) {
    const data = await this.practitionersService.resubmitMyApplication(user, dto, req.ip);
    return envelope(data, req);
  }
}

@ApiTags('Public Practitioner Directory')
@Controller('directory/practitioners')
export class DirectoryController {
  constructor(
    private readonly practitionersService: PractitionersService,
    private readonly orgService: OrganizationsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Search public directory of approved, active practitioners with complete profiles',
  })
  @ApiResponse({ status: 200, description: 'Paginated public practitioner profiles' })
  async list(@Query() query: QueryDirectoryPractitionersDto, @Req() req: Request) {
    const data = await this.practitionersService.listDirectory(query);
    return envelope(data, req);
  }

  @Get(':id')
  @ApiParam({ name: 'id', description: 'Practitioner UUID' })
  @ApiOperation({ summary: 'Get public profile of an approved, active practitioner' })
  @ApiResponse({ status: 200, description: 'Public practitioner profile' })
  @ApiResponse({ status: 404, description: 'Practitioner not found or not approved', type: ErrorResponseDto })
  async getOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const data = await this.practitionersService.getDirectoryById(id);
    return envelope(data, req);
  }
}
