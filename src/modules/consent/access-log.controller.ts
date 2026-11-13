import {
  Controller,
  Get,
  Query,
  UseGuards,
  Req,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { Request } from 'express';
import { ConsentService } from './consent.service';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { QueryAccessLogDto } from './dto';

@ApiTags('Access Audit Log')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('access-log')
export class AccessLogController {
  constructor(private readonly consentService: ConsentService) {}

  private envelope<T>(data: T, req: Request) {
    const isPaginated = data && typeof data === 'object' && 'items' in data && 'meta' in data;
    const requestId =
      (req as any)?.requestId ||
      (req?.headers?.['x-request-id'] as string) ||
      (req as any)?.id ||
      'unknown';

    if (isPaginated) {
      const p = data as any;
      return {
        success: true,
        data: p.items,
        meta: p.meta,
        requestId,
      };
    }

    return {
      success: true,
      data,
      requestId,
    };
  }

  @Get('me')
  @ApiOperation({
    summary: 'View patient personal health record access log',
    description:
      'Provides patients with complete visibility into who accessed or attempted to access their clinical records, including outcomes, timestamps, and purposes.',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Access audit logs returned with pagination metadata' })
  async getMyAccessLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query() filters: QueryAccessLogDto,
    @Req() req: Request,
  ) {
    const data = await this.consentService.getPatientAccessLogs(user, filters);
    return this.envelope(data, req);
  }
}

