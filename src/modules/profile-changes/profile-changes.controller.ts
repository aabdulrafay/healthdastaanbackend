import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { PaginationQueryDto } from 'src/common/dto/pagination.dto';
import { AuthenticatedUser, CurrentUser } from 'src/common/decorators/current-user.decorator';
import { Roles } from 'src/common/decorators/roles.decorator';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { envelope } from 'src/common/utils/envelope.util';
import {
  CreateProfileChangeRequestDto,
  ReviewProfileChangeRequestDto,
} from './dto/create-profile-change-request.dto';
import { ProfileChangesService } from './profile-changes.service';

@ApiTags('Profile Change Requests')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class ProfileChangesController {
  constructor(private readonly profileChangesService: ProfileChangesService) {}

  @Post('me/profile-change-requests')
  @Roles('patient', 'practitioner', 'org_staff')
  @ApiOperation({ summary: 'Request a locked profile-field correction' })
  @ApiResponse({ status: 201, description: 'Change request created' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProfileChangeRequestDto,
    @Req() request: Request,
  ) {
    return envelope(
      await this.profileChangesService.create(user, dto, request.ip),
      request,
    );
  }

  @Get('me/profile-change-requests')
  @Roles('patient', 'practitioner', 'org_staff')
  @ApiOperation({ summary: 'List the current user’s own profile change requests' })
  async listOwn(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
    @Req() request: Request,
  ) {
    return envelope(await this.profileChangesService.listOwn(user, query), request);
  }

  @Patch('me/profile-change-requests/:id/cancel')
  @Roles('patient', 'practitioner', 'org_staff')
  @ApiOperation({ summary: 'Cancel the current user’s pending profile change request' })
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() request: Request,
  ) {
    return envelope(await this.profileChangesService.cancel(user, id, request.ip), request);
  }

  @Get('admin/profile-change-requests')
  @Roles('verification_admin', 'super_admin')
  @ApiOperation({ summary: 'List pending profile change requests for review' })
  async listForReview(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
    @Req() request: Request,
  ) {
    return envelope(await this.profileChangesService.listForReview(user, query), request);
  }

  @Patch('admin/profile-change-requests/:id/approve')
  @Roles('verification_admin', 'super_admin')
  @ApiOperation({ summary: 'Approve and transactionally apply a profile change request' })
  async approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewProfileChangeRequestDto,
    @Req() request: Request,
  ) {
    return envelope(
      await this.profileChangesService.review(user, id, true, dto.note, request.ip),
      request,
    );
  }

  @Patch('admin/profile-change-requests/:id/reject')
  @Roles('verification_admin', 'super_admin')
  @ApiOperation({ summary: 'Reject a profile change request with a review note' })
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewProfileChangeRequestDto,
    @Req() request: Request,
  ) {
    return envelope(
      await this.profileChangesService.review(user, id, false, dto.note, request.ip),
      request,
    );
  }
}
