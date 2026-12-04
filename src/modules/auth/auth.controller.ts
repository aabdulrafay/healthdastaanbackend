import { Throttle } from '@nestjs/throttler';
import { Controller, Post, Get, Body, Req, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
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
  AuthResponseDto,
  RegisterResponseDto,
  TokenRefreshResponseDto,
  MessageResponseDto,
  UserProfileSummaryDto,
  SwitchRoleResponseDto,
  AddPractitionerRoleResponseDto,
} from './dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';
import { FeatureFlagsGuard, RequireFeatureFlag } from 'src/modules/feature-flags';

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
  async registerPatient(@Body() dto: RegisterPatientDto): Promise<RegisterResponseDto> {
    return this.authService.registerPatient(dto);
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
  async registerPractitioner(@Body() dto: RegisterPractitionerDto): Promise<RegisterResponseDto> {
    return this.authService.registerPractitioner(dto);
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
    description: 'Account locked, suspended, unverified, or PRACTITIONER_NOT_APPROVED',
    type: ErrorResponseDto,
  })
  async login(@Body() dto: LoginDto, @Req() req: Request): Promise<AuthResponseDto> {
    const ip = req.ip || (req.socket?.remoteAddress as string);
    const userAgent = req.headers['user-agent'];
    return this.authService.login(dto, ip, userAgent);
  }

  // ============================================================================
  // POST /v1/auth/verify-otp
  // ============================================================================
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify 6-digit OTP code to activate pending registration or verify account' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Verification successful',
    type: MessageResponseDto,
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
    return this.authService.switchRole(user.id, dto);
  }

  // ============================================================================
  // POST /v1/auth/logout
  // ============================================================================
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Logout and revoke the current session token family' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Logged out successfully',
    type: MessageResponseDto,
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  async logout(@Body() dto: RefreshTokenDto): Promise<MessageResponseDto> {
    return this.authService.logout(dto.refreshToken);
  }

  // ============================================================================
  // POST /v1/auth/client-credentials
  // ============================================================================
  @Post('client-credentials')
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
  @UseGuards(JwtAuthGuard)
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
    return this.authService.getProfile(user.id);
  }
}
