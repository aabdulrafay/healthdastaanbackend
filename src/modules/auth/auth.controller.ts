import { Throttle } from '@nestjs/throttler';
import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { ClientCredentialsLoginDto } from '../organizations/dto';
import {
  LoginDto,
  RegisterPatientDto,
  RegisterPractitionerDto,
  VerifyOtpDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  RefreshTokenDto,
  AuthResponseDto,
  RegisterResponseDto,
  TokenRefreshResponseDto,
  MessageResponseDto,
  UserProfileSummaryDto,
} from './dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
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
  @ApiOperation({ summary: 'Register a new patient account' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Patient account created. OTP verification code dispatched.',
    type: RegisterResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failed or missing required fields',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Email or phone number already in use',
  })
  async registerPatient(
    @Body() dto: RegisterPatientDto,
  ): Promise<RegisterResponseDto> {
    return this.authService.registerPatient(dto);
  }

  // ============================================================================
  // POST /v1/auth/register/practitioner
  // ============================================================================
  @Post('register/practitioner')
  @RequireFeatureFlag('auth.register.practitioner')
  @ApiOperation({ summary: 'Register a new healthcare practitioner account' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Practitioner account created. OTP dispatched. Pending admin credential review.',
    type: RegisterResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failed',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Email or phone number already in use',
  })
  async registerPractitioner(
    @Body() dto: RegisterPractitionerDto,
  ): Promise<RegisterResponseDto> {
    return this.authService.registerPractitioner(dto);
  }

  // ============================================================================
  // POST /v1/auth/login
  // ============================================================================
  @Post('login')
  @RequireFeatureFlag('auth.login')
  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 1000 : 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user with email/phone and password (Web & Mobile)' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Authentication successful. Returns access token, refresh token, and profile.',
    type: AuthResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid credentials',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Account is locked, suspended, or pending verification',
  })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
  ): Promise<AuthResponseDto> {
    const ip = req.ip || (req.socket?.remoteAddress as string);
    const userAgent = req.headers['user-agent'];
    return this.authService.login(dto, ip, userAgent);
  }

  // ============================================================================
  // POST /v1/auth/verify-otp
  // ============================================================================
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify 6-digit OTP code for account activation or password reset' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Verification successful',
    type: MessageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid or expired verification code',
  })
  async verifyOtp(@Body() dto: VerifyOtpDto): Promise<MessageResponseDto> {
    return this.authService.verifyOtp(dto);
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
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
  ): Promise<MessageResponseDto> {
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
  })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
  ): Promise<MessageResponseDto> {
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
    description: 'Invalid, expired, or reused refresh token',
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
  // POST /v1/auth/logout
  // ============================================================================
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout and revoke refresh token' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Logged out successfully',
    type: MessageResponseDto,
  })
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
    description: 'Exchange client_id and client_secret for a machine-to-machine access token with scopes',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Access token issued' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Invalid client credentials' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Organization is not active' })
  async clientCredentialsLogin(
    @Body() dto: ClientCredentialsLoginDto,
    @Req() req: Request,
  ) {
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip;
    return this.orgService.authenticateClientCredentials(
      dto.clientId,
      dto.clientSecret,
      ip,
    );
  }

  // ============================================================================
  // GET /v1/auth/me
  // ============================================================================
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get profile details of the currently authenticated user' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User profile retrieved',
    type: UserProfileSummaryDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized or token expired',
  })
  async getProfile(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<UserProfileSummaryDto> {
    return this.authService.getProfile(user.id);
  }
}
