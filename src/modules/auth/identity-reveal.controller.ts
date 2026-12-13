import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AuthService } from './auth.service';
import { RevealIdentityDto } from './dto';

@ApiTags('Identity')
@Controller('me/identity')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('patient', 'practitioner')
export class IdentityRevealController {
  constructor(private readonly authService: AuthService) {}

  @Post('reveal')
  @Throttle({ default: { limit: 3, ttl: 900000 } })
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Reveal the authenticated user’s own identity number after password re-confirmation',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Full identity number returned once; response is not cacheable',
    schema: {
      type: 'object',
      properties: {
        identityType: { type: 'string', example: 'cnic' },
        issuingCountry: { type: 'string', nullable: true, example: 'PK' },
        value: { type: 'string', example: '12345-1234567-1' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Password re-confirmation failed',
    type: ErrorResponseDto,
  })
  async reveal(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RevealIdentityDto,
    @Req() req: Request,
  ) {
    return this.authService.revealOwnIdentity(
      user.id,
      user.activeRole || user.role,
      dto,
      req.ip,
      req.headers['user-agent'],
    );
  }
}
