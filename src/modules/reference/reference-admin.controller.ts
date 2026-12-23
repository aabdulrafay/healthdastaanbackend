import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { Roles } from 'src/common/decorators/roles.decorator';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { envelope } from 'src/common/utils/envelope.util';
import { ReferenceService } from './reference.service';
import { UpdateCapabilitiesDto } from './dto/update-capabilities.dto';
import { UpdateCategoryStatusDto } from './dto/update-category-status.dto';

@ApiTags('Reference Administration')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('admin/reference')
export class ReferenceAdminController {
  constructor(private readonly referenceService: ReferenceService) {}

  @Get('practitioner-categories')
  @Roles('admin', 'super_admin', 'verification_admin', 'support_admin', 'compliance_admin', 'api_control_admin')
  @ApiOperation({ summary: 'List all practitioner categories including inactive ones for admin portal' })
  @ApiResponse({ status: 200, description: 'Full practitioner category reference list' })
  async listAllPractitionerCategories(@Req() request: Request) {
    return envelope(await this.referenceService.listAllPractitionerCategories(), request);
  }

  @Patch('practitioner-categories/:code/capabilities')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Update practitioner capabilities with an audited reason' })
  @ApiResponse({ status: 200, description: 'Capability flags updated' })
  @ApiResponse({ status: 403, description: 'Super admin role required' })
  async updateCapabilities(
    @Param('code') code: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateCapabilitiesDto,
    @Req() request: Request,
  ) {
    const data = await this.referenceService.updateCapabilities(code, user.id, dto, request.ip);
    return envelope(data, request);
  }

  @Patch('practitioner-categories/:code/active')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Enable or disable a practitioner category with an audited reason' })
  @ApiResponse({ status: 200, description: 'Category availability updated' })
  @ApiResponse({ status: 403, description: 'Super admin role required' })
  async updateCategoryStatus(
    @Param('code') code: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateCategoryStatusDto,
    @Req() request: Request,
  ) {
    const data = await this.referenceService.updateCategoryStatus(code, user.id, dto, request.ip);
    return envelope(data, request);
  }
}
