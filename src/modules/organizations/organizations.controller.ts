import {
  Controller,
  Get,
  Post,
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
import { RegisterOrganizationDto, OrganizationRegistrationResponseDto, CreateApiClientDto } from './dto';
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
  @Roles('org_owner', 'org_admin')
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
  @Roles('org_owner', 'org_admin')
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
}
