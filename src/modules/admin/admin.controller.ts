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
  Res,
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
  ApiProduces,
} from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AdminService } from './admin.service';
import { FeatureFlagResponseDto } from './dto/feature-flag-response.dto';
import {
  ListPractitionersQueryDto,
  ListUsersQueryDto,
  ApprovePractitionerDto,
  RejectPractitionerDto,
  RevokePractitionerDto,
  PractitionerDecisionResponseDto,
  UpdateUserStatusDto,
  CreateAdminDto,
  UpdateAdminDto,
  UpdateAdminNameDto,
  UpdateFeatureFlagDto,
  ListAuditLogsQueryDto,
  RecordPmdcCheckDto,
} from './dto';
import { PaginationQueryDto } from 'src/common/dto/pagination.dto';
import { ListOrganizationsQueryDto, UpdateOrganizationStatusDto } from '../organizations/dto';
import { OrganizationsService } from '../organizations/organizations.service';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { MfaVerifiedGuard } from 'src/common/guards/mfa-verified.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';

@ApiTags('Admin')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, MfaVerifiedGuard)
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
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  async listUsers(@Query() query: ListUsersQueryDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.listUsers(query, admin);
  }

  @Get('users/:id')
  @Roles('super_admin', 'support_admin', 'verification_admin')
  @ApiOperation({ summary: 'Get full profile and status details for a user' })
  @ApiParam({ name: 'id', description: 'User UUID', example: 'c0000000-0000-4000-8000-000000000001' })
  @ApiResponse({ status: HttpStatus.OK, description: 'User details retrieved' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'User not found', type: ErrorResponseDto })
  async getUserById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.adminService.getUserById(id, admin);
  }

  @Patch('users/:id/status')
  @Roles('super_admin', 'support_admin', 'verification_admin')
  @ApiOperation({ summary: 'Change user status (active, suspended, blocked)' })
  @ApiParam({ name: 'id', description: 'User UUID', example: 'c0000000-0000-4000-8000-000000000001' })
  @ApiResponse({ status: HttpStatus.OK, description: 'User status successfully updated' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid status', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'User not found', type: ErrorResponseDto })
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
  @ApiOperation({ summary: 'Revoke all active refresh tokens and sessions for a user' })
  @ApiParam({ name: 'id', description: 'User UUID', example: 'c0000000-0000-4000-8000-000000000001' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Tokens successfully revoked' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'User not found', type: ErrorResponseDto })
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
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  async listAdmins(@Query() query: PaginationQueryDto) {
    return this.adminService.listAdmins(query);
  }

  @Post('admins')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Create a new admin user with specific privileges (Super Admin only)' })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Admin successfully created' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Validation error', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Email or phone already in use', type: ErrorResponseDto })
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
  @ApiParam({ name: 'id', description: 'Admin User UUID', example: 'c0000000-0000-4000-8000-000000000001' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Admin profile updated' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Cannot demote the last super admin',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Admin not found', type: ErrorResponseDto })
  async updateAdmin(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateAdminDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.updateAdmin(id, dto, admin.id, this.getClientIp(req));
  }

  @Patch('me/name')
  @Roles('admin')
  @ApiOperation({ summary: 'Update the signed-in administrator full name' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Administrator name updated' })
  async updateOwnAdminName(
    @Body() dto: UpdateAdminNameDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.updateOwnAdminName(
      admin.id,
      dto.fullName,
      this.getClientIp(req),
    );
  }

  @Delete('admins/:id')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Delete an admin account (Super Admin only)' })
  @ApiParam({ name: 'id', description: 'Admin User UUID', example: 'c0000000-0000-4000-8000-000000000001' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Admin account removed' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Cannot delete self or the last super admin',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Admin not found', type: ErrorResponseDto })
  async deleteAdmin(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.deleteAdmin(id, admin.id, this.getClientIp(req));
  }

  @Post('admins/:id/mfa/reset')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin')
  @ApiOperation({ summary: 'Reset TOTP MFA enrollment and revoke sessions for an admin (Super Admin only)' })
  @ApiParam({ name: 'id', description: 'Admin User UUID', example: 'c0000000-0000-4000-8000-000000000001' })
  @ApiResponse({ status: HttpStatus.OK, description: 'MFA reset and sessions revoked' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Admin not found', type: ErrorResponseDto })
  async resetAdminMfa(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.resetAdminMfa(id, admin.id, this.getClientIp(req));
  }

  // ============================================================================
  // Feature Flags Management
  // ============================================================================

  @Get('feature-flags')
  @Roles('super_admin', 'api_control_admin')
  @ApiOperation({ summary: 'List approved feature flags and effective operational state' })
  @ApiResponse({ status: HttpStatus.OK, description: 'List of feature flags', type: [FeatureFlagResponseDto] })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  async listFeatureFlags() {
    return this.adminService.listFeatureFlags();
  }

  @Patch('feature-flags/:key')
  @Roles('super_admin', 'api_control_admin')
  @ApiOperation({ summary: 'Enable or disable a feature flag / API endpoint' })
  @ApiParam({ name: 'key', description: 'Feature flag key', example: 'auth.login' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Feature flag updated', type: FeatureFlagResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Feature flag key not found', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid flag state or missing disable reason', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Access denied or mandatory safeguard disablement rejected', type: ErrorResponseDto })
  async updateFeatureFlag(
    @Param('key') key: string,
    @Body() dto: UpdateFeatureFlagDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.updateFeatureFlag(key, dto, admin.id, this.getClientIp(req));
  }

  @Get('settings')
  @Roles('super_admin', 'api_control_admin', 'verification_admin', 'compliance_admin', 'support_admin')
  @ApiOperation({ summary: 'List system settings (e.g. fee_schedule)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'System settings retrieved' })
  async listSettings() {
    return this.adminService.listSettings();
  }

  @Patch('settings/:key')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Update a system setting (super_admin only, reason required)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'System setting updated' })
  async updateSetting(
    @Param('key') key: string,
    @Body() dto: { valueJson: Record<string, unknown>; reason: string },
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.updateSetting(key, dto, admin.id, this.getClientIp(req));
  }

  // ============================================================================
  // Audit Logs
  // ============================================================================

  @Get('audit-logs')
  @Roles('super_admin', 'compliance_admin')
  @ApiOperation({ summary: 'Query immutable system audit logs with filters' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Audit log entries retrieved' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  async listAuditLogs(@Query() query: ListAuditLogsQueryDto) {
    return this.adminService.listAuditLogs(query);
  }

  // ============================================================================
  // Practitioner Credential Verification (super_admin, verification_admin)
  // ============================================================================

  @Get('practitioners')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({
    summary: 'List practitioners (pending first) with optional status, search, and pagination',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Practitioners list retrieved' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid query parameters', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  async listPractitioners(@Query() query: ListPractitionersQueryDto) {
    return this.adminService.listPractitioners(query);
  }

  @Get('practitioners/:id')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({
    summary: 'Retrieve full practitioner profile and backend-proxied credential document references',
  })
  @ApiParam({ name: 'id', description: 'Practitioner UUID', example: 'd0000000-0000-4000-8000-000000000001' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Practitioner details retrieved' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Practitioner not found', type: ErrorResponseDto })
  async getPractitionerById(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.adminService.getPractitionerById(id);
  }

  @Get('practitioners/:id/credentials/:credentialId')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({ summary: 'Download/stream practitioner verification credential via backend proxy' })
  @ApiProduces('application/pdf', 'image/jpeg', 'image/png', 'application/octet-stream')
  @ApiParam({ name: 'id', description: 'Practitioner UUID', example: 'd0000000-0000-4000-8000-000000000001' })
  @ApiParam({ name: 'credentialId', description: 'Credential UUID', example: 'e0000000-0000-4000-8000-000000000001' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Credential binary stream' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Credential not found', type: ErrorResponseDto })
  async downloadPractitionerCredential(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('credentialId', new ParseUUIDPipe({ version: '4' })) credentialId: string,
    @Res() res: Response,
  ) {
    const file = await this.adminService.getPractitionerCredentialStream(id, credentialId);
    const safeName = file.fileName.replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    file.stream.pipe(res);
  }

  @Post('practitioners/:id/pmdc-register-check')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({
    summary: 'Record a manual PMDC public-register check; no automated lookup is performed',
  })
  @ApiParam({ name: 'id', description: 'Practitioner UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Manual PMDC check recorded' })
  async recordPmdcRegisterCheck(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RecordPmdcCheckDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.adminService.recordPmdcRegisterCheck(
      id,
      admin.id,
      dto.reason,
      this.getClientIp(req),
    );
  }

  @Post('practitioners/:id/approve')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({
    summary: 'Approve a pending practitioner application (atomic with org activation and audit log)',
  })
  @ApiParam({ name: 'id', description: 'Practitioner UUID', example: 'd0000000-0000-4000-8000-000000000001' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Practitioner and individual organization approved',
    type: PractitionerDecisionResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Practitioner account OTP is not verified (USER_NOT_VERIFIED)',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Practitioner not found', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Practitioner decision already recorded',
    type: ErrorResponseDto,
  })
  async approvePractitioner(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ApprovePractitionerDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<PractitionerDecisionResponseDto> {
    return this.adminService.approvePractitioner(
      id,
      admin.id,
      dto?.reason,
      this.getClientIp(req),
      dto?.acceptOtherQualification,
    );
  }

  @Post('practitioners/:id/reject')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({
    summary: 'Reject a pending practitioner application with required reason (atomic with audit log)',
  })
  @ApiParam({ name: 'id', description: 'Practitioner UUID', example: 'd0000000-0000-4000-8000-000000000001' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Practitioner rejected and active tokens revoked',
    type: PractitionerDecisionResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Missing or invalid rejection reason',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Practitioner not found', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Practitioner decision already recorded',
    type: ErrorResponseDto,
  })
  async rejectPractitioner(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RejectPractitionerDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<PractitionerDecisionResponseDto> {
    return this.adminService.rejectPractitioner(id, admin.id, dto.reason, this.getClientIp(req));
  }

  @Post('practitioners/:id/revoke')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({
    summary: 'Revoke an approved practitioner verification (sets rejected, suspends solo org, revokes sessions, audited)',
  })
  @ApiParam({ name: 'id', description: 'Practitioner UUID', example: 'd0000000-0000-4000-8000-000000000001' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Practitioner approval revoked and tokens invalidated',
    type: PractitionerDecisionResponseDto,
  })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Missing revocation reason', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Practitioner not found', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Practitioner is not approved', type: ErrorResponseDto })
  async revokePractitioner(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RevokePractitionerDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<PractitionerDecisionResponseDto> {
    return this.adminService.revokePractitioner(id, admin.id, dto.reason, this.getClientIp(req));
  }

  // ============================================================================
  // Organization Review & Approval (super_admin, verification_admin)
  // ============================================================================

  @Get('organizations')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({ summary: 'List healthcare organizations with optional status filtering' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Organizations list retrieved' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  async listOrganizations(@Query() query: ListOrganizationsQueryDto) {
    return this.orgService.listOrganizations(query);
  }

  @Get('organizations/:id')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({ summary: 'Retrieve full organization details including members and API clients' })
  @ApiParam({ name: 'id', description: 'Organization UUID', example: '11111111-2222-3333-4444-555555555555' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Organization details retrieved' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Organization not found', type: ErrorResponseDto })
  async getOrganizationById(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.orgService.getOrganizationById(id);
  }

  @Patch('organizations/:id/status')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({ summary: 'Approve, reject, or suspend a healthcare organization' })
  @ApiParam({ name: 'id', description: 'Organization UUID', example: '11111111-2222-3333-4444-555555555555' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Organization status updated' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid status value', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Organization not found', type: ErrorResponseDto })
  async updateOrganizationStatus(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateOrganizationStatusDto,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.updateOrganizationStatus(id, dto, admin.id, this.getClientIp(req));
  }

  @Patch('api-clients/:id/suspend')
  @Roles('super_admin', 'api_control_admin')
  @ApiOperation({ summary: 'Suspend an organization API client immediately (FR-080)' })
  @ApiParam({ name: 'id', description: 'API client UUID' })
  async suspendApiClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: { reason?: string },
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.suspendApiClient(admin.id, id, body?.reason ?? '', this.getClientIp(req));
  }

  @Patch('api-clients/:id/restore')
  @Roles('super_admin', 'api_control_admin')
  @ApiOperation({ summary: 'Restore a suspended organization API client (FR-080)' })
  @ApiParam({ name: 'id', description: 'API client UUID' })
  async restoreApiClient(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.orgService.restoreApiClient(admin.id, id, this.getClientIp(req));
  }
}
