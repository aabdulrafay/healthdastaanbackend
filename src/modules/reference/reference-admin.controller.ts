import {
  Body,
  Controller,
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

@ApiTags('Reference Administration')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin')
@Controller('admin/reference')
export class ReferenceAdminController {
  constructor(private readonly referenceService: ReferenceService) {}

  @Patch('practitioner-categories/:code/capabilities')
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
}
