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
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { Request } from 'express';
import { AdminService } from './admin.service';
import {
  ListPractitionersQueryDto,
  ListUsersQueryDto,
  UpdatePractitionerVerificationDto,
  UpdateUserStatusDto,
  CreateAdminDto,
  UpdateAdminDto,
  UpdateFeatureFlagDto,
  ListAuditLogsQueryDto,
} from './dto';
import { ListOrganizationsQueryDto, UpdateOrganizationStatusDto } from '../organizations/dto';
import { OrganizationsService } from '../organizations/organizations.service';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';

@ApiTags('Admin')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly orgService: OrganizationsService,
  ) {}

  private getClientIp(req: Request): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0].trim();
    }
    return req.ip;
  }

  // ============================================================================
  // User Management
  // ============================================================================

  @Get('users')
  @Roles('super_admin', 'support_admin', 'verification_admin')
  @ApiOperation({ summary: 'List all registered users with pagination and search' })
  @ApiResponse({ status: HttpStatus.OK, description: 'User list retrieved successfully' })
  async listUsers(@Query() query: ListUsersQueryDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.listUsers(query, admin);
  }

  @Get('users/:id')
  @Roles('super_admin', 'support_admin', 'verification_admin')
  @ApiOperation({ summary: 'Get full profile and status details for a user' })
  @ApiParam({ name: 'id', description: 'User UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'User details retrieved' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'User not found' })
  async getUserById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.adminService.getUserById(id, admin);
  }

  @Patch('users/:id/status')
  @Roles('super_admin', 'support_admin', 'verification_admin')
  @ApiOperation({ summary: 'Change user status (active, suspended, blocked)' })
  @ApiParam({ name: 'id', description: 'User UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'User status successfully updated' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'User not found' })
  async updateUserStatus(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.updateUserStatus(id, dto, admin.id, this.getClientIp(req), admin);
  }

  @Post('users/:id/revoke-tokens')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin', 'support_admin')
  @ApiOperation({ summary: 'Revoke all active refresh tokens for a user' })
  @ApiParam({ name: 'id', description: 'User UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Tokens successfully revoked' })
  async revokeUserTokens(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.revokeUserTokens(id, admin.id, this.getClientIp(req));
  }

  // ============================================================================
  // Admin Management (Master Admin / super_admin only)
  // ============================================================================

  @Get('admins')
  @Roles('super_admin')
  @ApiOperation({ summary: 'List all admin users (Super Admin only)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Admin list retrieved' })
  async listAdmins() {
    return this.adminService.listAdmins();
  }

  @Post('admins')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Create a new admin user with specific privileges (Super Admin only)' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Admin successfully created' })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Email or phone already in use' })
  async createAdmin(
    @Body() dto: CreateAdminDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.createAdmin(dto, admin.id, this.getClientIp(req));
  }

  @Patch('admins/:id')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Update admin roles, department, or privileges (Super Admin only)' })
  @ApiParam({ name: 'id', description: 'Admin User UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Admin profile updated' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Cannot demote the last super admin',
  })
  async updateAdmin(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateAdminDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.updateAdmin(id, dto, admin.id, this.getClientIp(req));
  }

  @Delete('admins/:id')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Delete an admin account (Super Admin only)' })
  @ApiParam({ name: 'id', description: 'Admin User UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Admin account removed' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Cannot delete self or the last super admin',
  })
  async deleteAdmin(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.deleteAdmin(id, admin.id, this.getClientIp(req));
  }

  // ============================================================================
  // Feature Flags Management
  // ============================================================================

  @Get('feature-flags')
  @Roles('super_admin', 'api_control_admin')
  @ApiOperation({ summary: 'List all system feature flags and operational state' })
  @ApiResponse({ status: HttpStatus.OK, description: 'List of feature flags' })
  async listFeatureFlags() {
    return this.adminService.listFeatureFlags();
  }

  @Patch('feature-flags/:key')
  @Roles('super_admin', 'api_control_admin')
  @ApiOperation({ summary: 'Enable or disable a feature flag / API endpoint' })
  @ApiParam({ name: 'key', description: 'Feature flag key (e.g. auth.login)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Feature flag updated' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Feature flag key not found' })
  async updateFeatureFlag(
    @Param('key') key: string,
    @Body() dto: UpdateFeatureFlagDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.updateFeatureFlag(key, dto, admin.id, this.getClientIp(req));
  }

  // ============================================================================
  // Audit Logs
  // ============================================================================

  @Get('audit-logs')
  @Roles('super_admin', 'compliance_admin')
  @ApiOperation({ summary: 'Query immutable system audit logs with filters' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Audit log entries retrieved' })
  async listAuditLogs(@Query() query: ListAuditLogsQueryDto) {
    return this.adminService.listAuditLogs(query);
  }

  // ============================================================================
  // Practitioner Credential Verification (super_admin, verification_admin)
  // ============================================================================

  @Get('practitioners')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({ summary: 'List practitioners with optional verification status filtering' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Practitioners list retrieved' })
  async listPractitioners(@Query() query: ListPractitionersQueryDto) {
    return this.adminService.listPractitioners(query);
  }

  @Get('practitioners/:id')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({ summary: 'Retrieve full practitioner profile and uploaded license credentials' })
  @ApiParam({ name: 'id', description: 'Practitioner UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Practitioner details retrieved' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Practitioner not found' })
  async getPractitionerById(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.adminService.getPractitionerById(id);
  }

  @Patch('practitioners/:id/verification')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({ summary: 'Approve, reject, or reset a practitioner credential verification' })
  @ApiParam({ name: 'id', description: 'Practitioner UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Practitioner verification status updated' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Practitioner not found' })
  async updatePractitionerVerification(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdatePractitionerVerificationDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.updatePractitionerVerification(id, dto, admin.id, this.getClientIp(req));
  }

  // ============================================================================
  // Organization Review & Approval (super_admin, verification_admin)
  // ============================================================================

  @Get('organizations')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({ summary: 'List healthcare organizations with optional status filtering' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Organizations list retrieved' })
  async listOrganizations(@Query() query: ListOrganizationsQueryDto) {
    return this.orgService.listOrganizations(query);
  }

  @Get('organizations/:id')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({ summary: 'Retrieve full organization details including members and API clients' })
  @ApiParam({ name: 'id', description: 'Organization UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Organization details retrieved' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Organization not found' })
  async getOrganizationById(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.orgService.getOrganizationById(id);
  }

  @Patch('organizations/:id/status')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({ summary: 'Approve, reject, or suspend a healthcare organization' })
  @ApiParam({ name: 'id', description: 'Organization UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Organization status updated' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Organization not found' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid status value' })
  async updateOrganizationStatus(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateOrganizationStatusDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.updateOrganizationStatus(id, dto, admin.id, this.getClientIp(req));
  }
}
