import { Throttle } from '@nestjs/throttler';
import { Controller, Post, Get, Delete, Body, Param, Req, Header, HttpCode, HttpStatus, ParseUUIDPipe, UseGuards, ForbiddenException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { ClientCredentialsLoginDto } from '../organizations/dto';
import {
  LoginDto,
  RegisterPatientDto,
  RegisterPractitionerDto,
  VerifyOtpDto,
  ResendOtpDto,
  SwitchRoleDto,
  AddPractitionerRoleDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  RefreshTokenDto,
  LogoutDto,
  AuthResponseDto,
  RegisterResponseDto,
  TokenRefreshResponseDto,
  MessageResponseDto,
  UserProfileSummaryDto,
  SwitchRoleResponseDto,
  AddPractitionerRoleResponseDto,
  MfaSetupDto,
  MfaSetupVerifyDto,
  MfaChallengeDto,
  MfaRegenerateRecoveryCodesDto,
  MfaSetupResponseDto,
  MfaSetupVerifyResponseDto,
  MfaRecoveryCodesResponseDto,
  StartContactVerificationDto,
  ConfirmContactVerificationDto,
} from './dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { MfaVerifiedGuard } from 'src/common/guards/mfa-verified.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AllowApplicationSession } from 'src/common/decorators/allow-application-session.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ErrorResponseDto, RateLimitedResponseDto } from 'src/common/dto/api-response.dto';
import { FeatureFlagsGuard, RequireFeatureFlag } from 'src/modules/feature-flags';
import { SessionInfoDto, SessionRevocationDto, SessionStatusDto } from './dto/session.dto';
import { loginForbiddenSchema, verifyOtpSuccessSchema } from './dto/auth-response.schemas';

const mfaRateLimitedResponse = {
  status: HttpStatus.TOO_MANY_REQUESTS,
  description: 'MFA attempt limit or route throttle reached',
  type: RateLimitedResponseDto,
  headers: {
    'Retry-After': {
      description: 'Seconds to wait before retrying, when available',
      schema: { type: 'integer', minimum: 1 },
    },
  },
};

@ApiTags('Auth')
@UseGuards(FeatureFlagsGuard)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly orgService: OrganizationsService,
  ) {}

  // ============================================================================
  // POST /v1/auth/register/patient
  // ============================================================================
  @Post('register/patient')
  @RequireFeatureFlag('auth.register.patient')
  @ApiOperation({ summary: 'Stage patient registration and send OTP verification challenge' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Verification challenge created and OTP dispatched. Account activates after OTP verification.',
    type: RegisterResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failed, weak password, or invalid nationality identifier',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Generic conflict when identity or contact already belongs to an existing account',
    type: ErrorResponseDto,
  })
  async registerPatient(
    @Body() dto: RegisterPatientDto,
    @Req() req: Request,
  ): Promise<RegisterResponseDto> {
    return this.authService.registerPatient(dto, req.ip);
  }

  // ============================================================================
  // POST /v1/auth/register/practitioner
  // ============================================================================
  @Post('register/practitioner')
  @RequireFeatureFlag('auth.register.practitioner')
  @ApiOperation({ summary: 'Stage practitioner registration and send OTP verification challenge' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description:
      'Verification challenge created and OTP dispatched. Practitioner application is submitted upon OTP verification.',
    type: RegisterResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failed',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Registration number, email, or phone already registered',
    type: ErrorResponseDto,
  })
  async registerPractitioner(
    @Body() dto: RegisterPractitionerDto,
    @Req() req: Request,
  ): Promise<RegisterResponseDto> {
    return this.authService.registerPractitioner(dto, req.ip);
  }

  // ============================================================================
  // POST /v1/auth/roles/practitioner (Authenticated verified patient -> add role)
  // ============================================================================
  @Post('roles/practitioner')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient')
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Submit a practitioner application for an existing authenticated verified patient',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Practitioner application submitted with pending administrator approval',
    type: AddPractitionerRoleResponseDto,
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Caller does not hold an active patient role',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Practitioner profile or PMDC registration number already exists',
    type: ErrorResponseDto,
  })
  async addPractitionerRole(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddPractitionerRoleDto,
  ): Promise<AddPractitionerRoleResponseDto> {
    return this.authService.addPractitionerRole(user.id, dto);
  }

  // ============================================================================
  // POST /v1/auth/login
  // ============================================================================
  @Post('login')
  @RequireFeatureFlag('auth.login')
  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 1000 : 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user with email, phone, or CNIC and password' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Authentication successful. Returns access token, refresh token, and profile.',
    type: AuthResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid credentials',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Sign-in denied, including wrong portal, or limited practitioner application access issued',
    schema: loginForbiddenSchema,
  })
  async login(@Body() dto: LoginDto, @Req() req: Request): Promise<AuthResponseDto> {
    const ip = req.ip || (req.socket?.remoteAddress as string);
    const userAgent = req.headers['user-agent'];
    return this.authService.login(dto, ip, userAgent);
  }

  // ============================================================================
  // 3B. ADMIN TOTP MFA ENDPOINTS (S2-01)
  // ============================================================================
  @Post('mfa/setup')
  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 1000 : 10, ttl: 300000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Begin TOTP MFA enrollment using an mfaToken of purpose "enroll"' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Returns otpauth URI for TOTP authenticator', type: MfaSetupResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Invalid or expired MFA token', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'MFA token required or wrong purpose', type: ErrorResponseDto })
  @ApiResponse(mfaRateLimitedResponse)
  async setupMfa(@Body() dto: MfaSetupDto, @Req() req: Request): Promise<MfaSetupResponseDto> {
    const authHeader = req.headers?.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip;
    return this.authService.setupMfa(dto.mfaToken || bearer, ip);
  }

  @Post('mfa/setup/verify')
  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 1000 : 10, ttl: 300000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify first TOTP code to activate admin MFA and receive recovery codes and tokens' })
  @ApiResponse({ status: HttpStatus.OK, description: 'MFA enrolled and verified session issued', type: MfaSetupVerifyResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Invalid TOTP or MFA token', type: ErrorResponseDto })
  @ApiResponse(mfaRateLimitedResponse)
  async verifyMfaSetup(
    @Body() dto: MfaSetupVerifyDto,
    @Req() req: Request,
  ): Promise<MfaSetupVerifyResponseDto> {
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip;
    const userAgent = req.headers['user-agent'];
    return this.authService.verifyMfaSetup(dto, ip, userAgent);
  }

  @Post('mfa/challenge')
  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 1000 : 10, ttl: 300000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify TOTP code or one-time recovery code to complete admin login' })
  @ApiResponse({ status: HttpStatus.OK, description: 'MFA verified; returns access/refresh tokens with mfaVerified=true', type: AuthResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Invalid, expired, or reused MFA factor', type: ErrorResponseDto })
  @ApiResponse(mfaRateLimitedResponse)
  async verifyMfaChallenge(
    @Body() dto: MfaChallengeDto,
    @Req() req: Request,
  ): Promise<AuthResponseDto> {
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip;
    const userAgent = req.headers['user-agent'];
    return this.authService.verifyMfaChallenge(dto, ip, userAgent);
  }

  @Post('mfa/recovery-codes/regenerate')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard, MfaVerifiedGuard)
  @Roles('admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Regenerate 10 new single-use MFA recovery codes (requires fresh TOTP verification)' })
  @ApiResponse({ status: HttpStatus.OK, description: 'New recovery codes issued once', type: MfaRecoveryCodesResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Invalid fresh TOTP code', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Admin MFA session required', type: ErrorResponseDto })
  @ApiResponse(mfaRateLimitedResponse)
  async regenerateMfaRecoveryCodes(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MfaRegenerateRecoveryCodesDto,
    @Req() req: Request,
  ): Promise<MfaRecoveryCodesResponseDto> {
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip;
    return this.authService.regenerateMfaRecoveryCodes(user.id, dto, ip);
  }

  // ============================================================================
  // POST /v1/auth/verify-otp
  // ============================================================================
  @Post('verify-otp')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify 6-digit OTP code to activate pending registration or verify account' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Verification successful. Practitioner applicants may receive limited application access.',
    schema: verifyOtpSuccessSchema,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid, expired, or replayed verification code',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Concurrent identity conflict during registration finalization',
    type: ErrorResponseDto,
  })
  async verifyOtp(@Body() dto: VerifyOtpDto): Promise<MessageResponseDto> {
    return this.authService.verifyOtp(dto);
  }

  // ============================================================================
  // POST /v1/auth/resend-otp
  // ============================================================================
  @Post('resend-otp')
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resend a fresh OTP code (rate limited, enumeration-safe, invalidates prior code)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Generic response dispatched regardless of account existence',
    type: MessageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Rate limit exceeded',
    type: ErrorResponseDto,
  })
  async resendOtp(@Body() dto: ResendOtpDto): Promise<MessageResponseDto> {
    return this.authService.resendOtp(dto);
  }

  // ============================================================================
  // POST /v1/auth/forgot-password
  // ============================================================================
  @Post('forgot-password')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @RequireFeatureFlag('auth.forgot_password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a password reset OTP code' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reset code sent if account exists (enumeration-safe)',
    type: MessageResponseDto,
  })
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<MessageResponseDto> {
    return this.authService.forgotPassword(dto);
  }

  // ============================================================================
  // POST /v1/auth/reset-password
  // ============================================================================
  @Post('reset-password')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set a new password using verified OTP code' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Password reset successfully',
    type: MessageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid or expired code, or password does not meet requirements',
    type: ErrorResponseDto,
  })
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<MessageResponseDto> {
    return this.authService.resetPassword(dto);
  }

  // ============================================================================
  // POST /v1/auth/refresh
  // ============================================================================
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange refresh token for a new token pair (Token Rotation)' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Token rotated successfully',
    type: TokenRefreshResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid, expired, or reused refresh token (revokes whole session family)',
    type: ErrorResponseDto,
  })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
  ): Promise<TokenRefreshResponseDto> {
    const ip = req.ip || (req.socket?.remoteAddress as string);
    const userAgent = req.headers['user-agent'];
    return this.authService.refreshTokens(dto, ip, userAgent);
  }

  @Get('session')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient', 'practitioner', 'org_staff', 'admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Get remaining session time without renewing activity' })
  @ApiResponse({ status: HttpStatus.OK, type: SessionStatusDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, type: ErrorResponseDto })
  getSession(@CurrentUser() user: AuthenticatedUser): SessionStatusDto {
    this.requireSessionFamily(user);
    return user.sessionStatus!;
  }

  @Get('sessions')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient', 'practitioner', 'org_staff', 'admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List own active sessions' })
  @ApiResponse({ status: HttpStatus.OK, type: [SessionInfoDto] })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, type: ErrorResponseDto })
  listSessions(@CurrentUser() user: AuthenticatedUser): Promise<SessionInfoDto[]> {
    return this.authService.listSessions(user.id, this.requireSessionFamily(user), user.roles.includes('admin'));
  }

  @Delete('sessions/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient', 'practitioner', 'org_staff', 'admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Revoke an own session by its stable session ID' })
  @ApiResponse({ status: HttpStatus.OK, type: SessionRevocationDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, type: ErrorResponseDto })
  revokeSession(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    this.requireSessionFamily(user);
    return this.authService.revokeSession(user.id, id);
  }

  @Post('sessions/sign-out-others')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient', 'practitioner', 'org_staff', 'admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Revoke all other sessions for the signed-in user' })
  @ApiResponse({ status: HttpStatus.OK, type: SessionRevocationDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, type: ErrorResponseDto })
  signOutOtherSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.signOutOtherSessions(user.id, this.requireSessionFamily(user));
  }

  private requireSessionFamily(user: AuthenticatedUser): string {
    if (user.roles.includes('admin') && !user.mfaVerified) {
      throw new ForbiddenException({ errorCode: 'MFA_REQUIRED', message: 'Complete MFA to manage sessions.' });
    }
    if (!user.fid || !user.sessionStatus) {
      throw new ForbiddenException('A user session is required.');
    }
    return user.fid;
  }

  // ============================================================================
  // POST /v1/auth/switch-role
  // ============================================================================
  @Post('switch-role')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Switch active role for dual-role user after verifying live DB approval' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Active role switched and refreshed access token issued',
    type: SwitchRoleResponseDto,
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Requested role is unapproved (PRACTITIONER_NOT_APPROVED) or ineligible',
    type: ErrorResponseDto,
  })
  async switchRole(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SwitchRoleDto,
  ): Promise<SwitchRoleResponseDto> {
    return this.authService.switchRole(user.id, dto, user.fid, Boolean(user.mfaVerified));
  }

  // ============================================================================
  // POST /v1/auth/logout
  // ============================================================================
  @Post('logout')
  @AllowApplicationSession()
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Logout and revoke the current session token family or application session (works even after access expiry)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Logged out successfully',
    type: MessageResponseDto,
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  async logout(@Body() dto: LogoutDto, @Req() req: Request): Promise<MessageResponseDto> {
    const authHeader = req.headers?.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    return this.authService.logout(dto, bearer);
  }

  // ============================================================================
  // POST /v1/auth/client-credentials
  // ============================================================================
  @Post('client-credentials')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'OAuth2 Client Credentials Grant for system-to-system integrations',
    description:
      'Exchange client_id and client_secret for a machine-to-machine access token with scopes',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Access token issued' })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid client credentials',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Organization is not active',
    type: ErrorResponseDto,
  })
  async clientCredentialsLogin(@Body() dto: ClientCredentialsLoginDto, @Req() req: Request) {
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip;
    return this.orgService.authenticateClientCredentials(dto.clientId, dto.clientSecret, ip);
  }

  // ============================================================================
  // GET /v1/auth/me
  // ============================================================================
  @Get('me')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient', 'practitioner', 'org_staff', 'admin')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Get profile details of the currently authenticated user' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User profile retrieved',
    type: UserProfileSummaryDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized or token expired',
    type: ErrorResponseDto,
  })
  async getProfile(@CurrentUser() user: AuthenticatedUser): Promise<UserProfileSummaryDto> {
    return this.authService.getProfile(user.id, user.activeRole || user.role);
  }

  @Post('me/verify/start')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient', 'practitioner', 'org_staff', 'admin')
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start verification of an unverified contact or a proposed new contact value',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Verification code dispatched', type: MessageResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  async startContactVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: StartContactVerificationDto,
  ): Promise<MessageResponseDto> {
    return this.authService.startContactVerification(user.id, dto);
  }

  @Post('me/verify/confirm')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient', 'practitioner', 'org_staff', 'admin')
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm verification of a contact or proposed contact change' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Contact verified', type: MessageResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid or expired code', type: ErrorResponseDto })
  async confirmContactVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ConfirmContactVerificationDto,
  ): Promise<MessageResponseDto> {
    return this.authService.confirmContactVerification(user.id, dto);
  }
}
