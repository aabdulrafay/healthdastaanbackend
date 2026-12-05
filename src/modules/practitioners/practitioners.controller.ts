import {
  Controller,
  Get,
  Patch,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { Request } from 'express';
import { PractitionersService } from './practitioners.service';
import {
  QueryDirectoryPractitionersDto,
  UpdatePractitionerProfileDto,
} from './dto/practitioners.dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';
import { envelope } from 'src/common/utils/envelope.util';

@ApiTags('Practitioner Profile')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('practitioner')
@Controller('practitioners')
export class PractitionersController {
  constructor(private readonly practitionersService: PractitionersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get own approved practitioner profile' })
  @ApiResponse({ status: 200, description: 'Practitioner profile returned' })
  @ApiResponse({ status: 403, description: 'Approved practitioner role required', type: ErrorResponseDto })
  async getMe(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.practitionersService.getMyProfile(user);
    return envelope(data, req);
  }

  @Patch('me')
  @ApiOperation({
    summary: 'Update editable practitioner profile fields (bio, qualification, languages, serviceMode, fee)',
  })
  @ApiResponse({ status: 200, description: 'Practitioner profile updated' })
  @ApiResponse({
    status: 400,
    description: 'Validation error or attempt to modify locked verification fields',
    type: ErrorResponseDto,
  })
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePractitionerProfileDto,
    @Req() req: Request,
  ) {
    const data = await this.practitionersService.updateMyProfile(user, dto);
    return envelope(data, req);
  }
}

@ApiTags('Public Practitioner Directory')
@Controller('directory/practitioners')
export class DirectoryController {
  constructor(private readonly practitionersService: PractitionersService) {}

  @Get()
  @ApiOperation({
    summary: 'Search public directory of approved, active practitioners with complete profiles',
  })
  @ApiResponse({ status: 200, description: 'Paginated public practitioner profiles' })
  async list(@Query() query: QueryDirectoryPractitionersDto, @Req() req: Request) {
    const data = await this.practitionersService.listDirectory(query);
    return envelope(data, req);
  }

  @Get(':id')
  @ApiParam({ name: 'id', description: 'Practitioner UUID' })
  @ApiOperation({ summary: 'Get public profile of an approved, active practitioner' })
  @ApiResponse({ status: 200, description: 'Public practitioner profile' })
  @ApiResponse({ status: 404, description: 'Practitioner not found or not approved', type: ErrorResponseDto })
  async getOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const data = await this.practitionersService.getDirectoryById(id);
    return envelope(data, req);
  }
}
