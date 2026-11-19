import { Controller, Get, Query, UseGuards, Req, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';
import { ConsentService } from './consent.service';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { envelope } from 'src/common/utils/envelope.util';
import { QueryAccessLogDto, AccessLogEntryDto } from './dto';

@ApiTags('Access Audit Log')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('access-log')
export class AccessLogController {
  constructor(private readonly consentService: ConsentService) {}

  @Get('me')
  @Roles('patient')
  @ApiOperation({
    summary: 'View patient personal health record access log',
    description:
      'Provides patients with complete visibility into who accessed or attempted to access their clinical records, including outcomes, timestamps, and purposes.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Access audit logs returned with pagination metadata',
    type: [AccessLogEntryDto],
  })
  async getMyAccessLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query() filters: QueryAccessLogDto,
    @Req() req: Request,
  ) {
    const data = await this.consentService.getPatientAccessLogs(user, filters);
    return envelope(data, req);
  }
}
