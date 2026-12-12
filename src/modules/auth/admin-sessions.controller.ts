import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';
import { JwtAuthGuard, MfaVerifiedGuard, RolesGuard } from 'src/common/guards';
import { RevokeAdminSessionsDto, SessionRevocationDto } from './dto/session.dto';
import { SessionService } from './session.service';

@ApiTags('Admin')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, MfaVerifiedGuard)
@Controller('admin/admins')
export class AdminSessionsController {
  constructor(private readonly sessions: SessionService) {}

  @Post(':id/sessions/revoke')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin')
  @ApiOperation({ summary: 'Revoke another administrator’s sessions with an audited reason' })
  @ApiResponse({ status: HttpStatus.OK, type: SessionRevocationDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, type: ErrorResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, type: ErrorResponseDto })
  revoke(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeAdminSessionsDto,
  ) {
    return this.sessions.revokeAdmin(actor.id, id, dto.reason);
  }
}
