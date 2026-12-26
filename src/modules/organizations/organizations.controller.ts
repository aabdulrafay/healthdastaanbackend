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
  HttpStatus,
  UseGuards,
  HttpCode,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { Request } from 'express';
import { OrganizationsService } from './organizations.service';
import {
  RegisterOrganizationDto,
  OrganizationRegistrationResponseDto,
  CreateApiClientDto,
  AddOrgMemberDto,
  UpdateOrgMemberDto,
  AffiliatePractitionerDto,
  UpdatePractitionerAffiliationDto,
  CreateDepartmentDto,
  UpdateDepartmentDto,
  CreateOrgServiceDto,
  UpdateOrgServiceDto,
  UpdateOrganizationProfileDto,
} from './dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { FeatureFlagsGuard } from '../feature-flags/feature-flags.guard';
import { RequireFeatureFlag } from '../feature-flags/feature-flag.decorator';

@ApiTags('Organizations')
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly orgService: OrganizationsService) {}

  private getClientIp(req: Request): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0].trim();
    }
    return req.ip;
  }

  // ============================================================================
  // 1. Organization Registration (Public)
  // ============================================================================

  @Post('register')
  @UseGuards(FeatureFlagsGuard)
  @RequireFeatureFlag('organizations.register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Initiate healthcare organization registration (OTP-first)',
    description:
      'Stages an organization registration and dispatches an email verification OTP to the prospective owner/admin. The organization, owner user, and membership are persisted only after OTP verification. Platform admin approval is required before activation.',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Organization registration staged and email OTP challenge issued',
    type: OrganizationRegistrationResponseDto,
  })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation failed' })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Official email or admin email/phone already registered',
  })
  async registerOrganization(@Body() dto: RegisterOrganizationDto, @Req() req: Request) {
    return this.orgService.registerOrganization(dto, this.getClientIp(req));
  }

  // ============================================================================
  // 2. Organization API Clients Management (Owner / Admin Only)
  // ============================================================================

  @Get('me/api-clients')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'List API clients belonging to the authenticated user’s organization',
  })
  @ApiQuery({ name: 'organizationId', required: false, description: 'Optional organization UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'List of active/revoked API clients' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Not a member of the organization' })
  async listApiClients(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId') organizationId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedPage = page ? Number.parseInt(page, 10) : 1;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 20;
    return this.orgService.listApiClients(user.id, organizationId, {
      page: Number.isNaN(parsedPage) ? 1 : parsedPage,
      limit: Number.isNaN(parsedLimit) ? 20 : parsedLimit,
    });
  }

  @Post('me/api-clients')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin')
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new OAuth2 API Client for EHR / FHIR machine-to-machine integration',
    description:
      'Generates clientId and a raw clientSecret. The clientSecret is shown only once upon creation and cannot be retrieved later.',
  })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'API Client created with credentials' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Organization not in verified status',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Requires owner or admin role in organization',
  })
  async createApiClient(
    @Body() dto: CreateApiClientDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.createApiClient(user.id, dto, this.getClientIp(req));
  }

  @Delete('me/api-clients/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Revoke an organization API client credential' })
  @ApiParam({ name: 'id', description: 'API Client UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'API Client revoked' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'API Client not found' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Insufficient permissions' })
  async deleteApiClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.deleteApiClient(user.id, id, this.getClientIp(req));
  }

  @Post('me/api-clients/:id/rotate')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin')
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate an organization API client secret' })
  async rotateApiClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.rotateApiClient(user.id, id, this.getClientIp(req));
  }

  // ============================================================================
  // 3. Organization Overview, Staff Members & Practitioner Affiliations (G1)
  // ============================================================================

  @Get('me')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'org_front_desk', 'org_practitioner', 'practitioner')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Get active organization overview and counts' })
  async getMyOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId') organizationId?: string,
  ) {
    return this.orgService.getMyOrganizationOverview(user.id, organizationId);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Update incomplete organization profile fields' })
  async updateMyOrganization(
    @Body() dto: UpdateOrganizationProfileDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.updateMyOrganizationProfile(user.id, dto, this.getClientIp(req));
  }

  @Get('me/members')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'org_front_desk', 'org_practitioner', 'practitioner')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List organization staff members (paginated)' })
  async listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId') organizationId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
  ) {
    const parsedPage = page ? Number.parseInt(page, 10) : 1;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 20;
    return this.orgService.listMembers(user.id, organizationId, {
      page: Number.isNaN(parsedPage) ? 1 : parsedPage,
      limit: Number.isNaN(parsedLimit) ? 20 : parsedLimit,
      search,
    });
  }

  @Post('me/members')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'practitioner')
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add or invite an existing user as organization staff' })
  async addMember(
    @Body() dto: AddOrgMemberDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.addMember(user.id, dto, this.getClientIp(req));
  }

  @Patch('me/members/:memberId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'practitioner')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Update member role, department, or active/suspended status' })
  async updateMember(
    @Param('memberId', new ParseUUIDPipe({ version: '4' })) memberId: string,
    @Body() dto: UpdateOrgMemberDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.updateMember(user.id, memberId, dto, this.getClientIp(req));
  }

  @Get('me/practitioners')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'org_front_desk', 'org_practitioner', 'practitioner')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List affiliated practitioners in the organization (paginated)' })
  async listPractitioners(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId') organizationId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedPage = page ? Number.parseInt(page, 10) : 1;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 20;
    return this.orgService.listPractitioners(user.id, organizationId, {
      page: Number.isNaN(parsedPage) ? 1 : parsedPage,
      limit: Number.isNaN(parsedLimit) ? 20 : parsedLimit,
    });
  }

  @Post('me/practitioners')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin')
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Affiliate a verified practitioner with the organization' })
  async affiliatePractitioner(
    @Body() dto: AffiliatePractitionerDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.affiliatePractitioner(user.id, dto, this.getClientIp(req));
  }

  @Patch('me/practitioners/:roleId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Update practitioner affiliation department or active state' })
  async updatePractitionerAffiliation(
    @Param('roleId', new ParseUUIDPipe({ version: '4' })) roleId: string,
    @Body() dto: UpdatePractitionerAffiliationDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.updatePractitionerAffiliation(user.id, roleId, dto, this.getClientIp(req));
  }

  // ============================================================================
  // 4. Departments & Services (G2)
  // ============================================================================

  @Get('me/departments')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'org_front_desk', 'org_practitioner', 'practitioner')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List organization departments (paginated)' })
  async listDepartments(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId') organizationId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedPage = page ? Number.parseInt(page, 10) : 1;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 20;
    return this.orgService.listDepartments(user.id, organizationId, {
      page: Number.isNaN(parsedPage) ? 1 : parsedPage,
      limit: Number.isNaN(parsedLimit) ? 20 : parsedLimit,
    });
  }

  @Post('me/departments')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'practitioner')
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an organization department' })
  async createDepartment(
    @Body() dto: CreateDepartmentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.createDepartment(user.id, dto, this.getClientIp(req));
  }

  @Patch('me/departments/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'practitioner')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Update or deactivate/reactivate a department' })
  async updateDepartment(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateDepartmentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.updateDepartment(user.id, id, dto, this.getClientIp(req));
  }

  @Get('me/services')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'org_front_desk', 'org_practitioner', 'practitioner')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List organization services (paginated)' })
  async listServices(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId') organizationId?: string,
    @Query('departmentId') departmentId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedPage = page ? Number.parseInt(page, 10) : 1;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 20;
    return this.orgService.listServices(user.id, organizationId, {
      page: Number.isNaN(parsedPage) ? 1 : parsedPage,
      limit: Number.isNaN(parsedLimit) ? 20 : parsedLimit,
      departmentId,
    });
  }

  @Post('me/services')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'practitioner')
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an organization service' })
  async createService(
    @Body() dto: CreateOrgServiceDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.createService(user.id, dto, this.getClientIp(req));
  }

  @Patch('me/services/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'practitioner')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Update or deactivate/reactivate a service' })
  async updateService(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateOrgServiceDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.updateService(user.id, id, dto, this.getClientIp(req));
  }

  // ============================================================================
  // 5. Practitioner Affiliation Requests (FR-044 / R3)
  // ============================================================================

  @Get('directory')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('practitioner', 'patient', 'org_owner', 'org_admin', 'org_staff')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List verified healthcare organizations for practitioner affiliation' })
  async listDirectory(
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedPage = page ? Number.parseInt(page, 10) : 1;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 20;
    return this.orgService.listVerifiedOrganizationsDirectory(search, {
      page: Number.isNaN(parsedPage) ? 1 : parsedPage,
      limit: Number.isNaN(parsedLimit) ? 20 : parsedLimit,
    });
  }

  @Get('me/practitioner-requests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List practitioner affiliation requests for the organization' })
  async listPractitionerRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId') organizationId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedPage = page ? Number.parseInt(page, 10) : 1;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 20;
    return this.orgService.listPractitionerAffiliationRequests(user.id, organizationId, status, {
      page: Number.isNaN(parsedPage) ? 1 : parsedPage,
      limit: Number.isNaN(parsedLimit) ? 20 : parsedLimit,
    });
  }

  @Post('me/practitioner-requests/:roleId/accept')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin')
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a practitioner affiliation request' })
  async acceptPractitionerRequest(
    @Param('roleId', new ParseUUIDPipe({ version: '4' })) roleId: string,
    @Body() body: { departmentId?: string },
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.respondToPractitionerAffiliationRequest(
      user.id,
      roleId,
      'accept',
      body?.departmentId,
      this.getClientIp(req),
    );
  }

  @Post('me/practitioner-requests/:roleId/decline')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('org_staff', 'org_owner', 'org_admin')
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline a practitioner affiliation request' })
  async declinePractitionerRequest(
    @Param('roleId', new ParseUUIDPipe({ version: '4' })) roleId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.respondToPractitionerAffiliationRequest(
      user.id,
      roleId,
      'decline',
      undefined,
      this.getClientIp(req),
    );
  }
}
