import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
  HttpStatus,
  HttpCode,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { ConsentService } from './consent.service';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { FeatureFlagsGuard } from '../feature-flags/feature-flags.guard';
import { RequireFeatureFlag } from '../feature-flags/feature-flag.decorator';
import { envelope } from 'src/common/utils/envelope.util';
import {
  GrantConsentDto,
  WithdrawConsentDto,
  QueryConsentsDto,
  QueryReceivedConsentsDto,
  QueryAccessLogDto,
  ConsentResponseDto,
  AccessLogEntryDto,
} from './dto';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';

@ApiTags('Consent Management')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, FeatureFlagsGuard)
@Controller('consents')
export class ConsentController {
  constructor(private readonly consentService: ConsentService) {}

  private extractRequestContext(req: Request) {
    return {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] as string | undefined,
      requestId:
        (req as any)?.requestId || (req?.headers?.['x-request-id'] as string) || (req as any)?.id,
    };
  }

  // ============================================================================
  // 1. GRANT CONSENT (Patient)
  // ============================================================================

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles('patient')
  @RequireFeatureFlag('consents.grant')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Grant clinical data access consent to a practitioner or healthcare organization',
    description:
      'Creates a time-bound, purpose-restricted, and data-type-scoped consent policy. Only the patient who owns the record can grant consent.',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Consent granted successfully',
    type: ConsentResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid date boundaries or validation error',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Duplicate active consent already exists',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Target grantee entity not found', type: ErrorResponseDto })
  async grantConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GrantConsentDto,
    @Req() req: Request,
  ) {
    const reqContext = this.extractRequestContext(req);
    const data = await this.consentService.grantConsent(user, dto, reqContext);
    return envelope(data, req);
  }

  // ============================================================================
  // 2. LIST MY CONSENTS (Patient)
  // ============================================================================

  @Get('me')
  @Roles('patient')
  @ApiOperation({
    summary: 'List all consents granted by current patient',
    description:
      'Retrieves paginated list of consents granted by the authenticated patient with optional filters.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'List of patient consents with pagination metadata',
    type: [ConsentResponseDto],
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async listMyConsents(
    @CurrentUser() user: AuthenticatedUser,
    @Query() filters: QueryConsentsDto,
    @Req() req: Request,
  ) {
    const data = await this.consentService.listMyConsents(user, filters);
    return envelope(data, req);
  }

  // ============================================================================
  // 3. WITHDRAW CONSENT (Patient)
  // ============================================================================

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  @Roles('patient')
  @RequireFeatureFlag('consents.withdraw')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Withdraw an active consent',
    description:
      'Revokes an existing active consent immediately. Triggers automated purge of any AI vector embeddings associated with this consent.',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID of the consent record to withdraw',
    example: 'f0000000-0000-4000-8000-000000000001',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Consent withdrawn successfully',
    type: ConsentResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Consent is not active or already withdrawn',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Consent does not belong to the authenticated patient',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Consent not found', type: ErrorResponseDto })
  async withdrawConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WithdrawConsentDto,
    @Req() req: Request,
  ) {
    const reqContext = this.extractRequestContext(req);
    const data = await this.consentService.withdrawConsent(user, id, dto, reqContext);
    return envelope(data, req);
  }

  // ============================================================================
  // 4. LIST RECEIVED CONSENTS (Practitioner / Organization)
  // ============================================================================

  @Get('received')
  @Roles('practitioner', 'org_staff')
  @ApiOperation({
    summary: 'List consents received by current practitioner or organization',
    description:
      'Retrieves consents where the calling practitioner or their organization is designated as the authorized grantee.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'List of received consents with pagination metadata',
    type: [ConsentResponseDto],
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Caller lacks practitioner or org_staff role',
    type: ErrorResponseDto,
  })
  async listReceivedConsents(
    @CurrentUser() user: AuthenticatedUser,
    @Query() filters: QueryReceivedConsentsDto,
    @Req() req: Request,
  ) {
    const data = await this.consentService.listReceivedConsents(user, filters);
    return envelope(data, req);
  }

  // ============================================================================
  // 5. PATIENT ACCESS LOG (Sub-route alias under consents - Deprecated)
  // ============================================================================

  @Get('access-log/me')
  @Roles('patient')
  @ApiOperation({
    summary: 'View patient access audit log (alias)',
    description:
      'Retrieves paginated audit log of all access events concerning the authenticated patient. Deprecated: use GET /v1/access-log/me instead.',
    deprecated: true,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Patient access audit logs returned',
    type: [AccessLogEntryDto],
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized', type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Patient role required', type: ErrorResponseDto })
  async getAccessLogsUnderConsents(
    @CurrentUser() user: AuthenticatedUser,
    @Query() filters: QueryAccessLogDto,
    @Req() req: Request,
  ) {
    const data = await this.consentService.getPatientAccessLogs(user, filters);
    return envelope(data, req);
  }
}
