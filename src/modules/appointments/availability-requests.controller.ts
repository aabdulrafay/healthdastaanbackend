import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedUser, CurrentUser } from 'src/common/decorators/current-user.decorator';
import { RequireCompleteProfile } from 'src/common/decorators/require-complete-profile.decorator';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { ProfileCompletionGuard } from 'src/common/guards/profile-completion.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { envelope } from 'src/common/utils/envelope.util';
import { CursorPaginationQueryDto } from 'src/common/dto/pagination.dto';
import { FeatureFlagsGuard, RequireFeatureFlag } from '../feature-flags';
import { AvailabilityRequestsService } from './availability-requests.service';
import {
  CreateAppointmentRequestDto,
  CreateConsultationRequestDto,
  DeclineRequestDto,
  ProposeAppointmentTimeDto,
  QueryAvailablePractitionersDto,
  UpdateAvailabilityDto,
} from './dto';

@ApiTags('Practitioner Availability')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('practitioner')
@Controller('practitioners/me')
export class PractitionerAvailabilityController {
  constructor(private readonly service: AvailabilityRequestsService) {}

  @Get('availability')
  @ApiOperation({ summary: 'Get current practitioner availability status and offline reason' })
  @ApiResponse({ status: 200, description: 'Availability status returned' })
  async getAvailability(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.service.getMyAvailability(user);
    return envelope(data, req);
  }

  @Patch('availability')
  @ApiOperation({ summary: 'Set practitioner availability online or offline' })
  @ApiResponse({ status: 200, description: 'Availability status updated' })
  @ApiResponse({ status: 403, description: 'Approved practitioner or feature flag required', type: ErrorResponseDto })
  async updateAvailability(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAvailabilityDto,
    @Req() req: Request,
  ) {
    const data = await this.service.updateMyAvailability(user, dto, req.ip);
    return envelope(data, req);
  }

  @Post('heartbeat')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh online practitioner heartbeat timestamp' })
  @ApiResponse({ status: 200, description: 'Heartbeat recorded' })
  async heartbeat(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const data = await this.service.heartbeat(user);
    return envelope(data, req);
  }

  @Get('consultation-requests')
  @UseGuards(FeatureFlagsGuard)
  @RequireFeatureFlag('instant_consultation')
  @ApiOperation({ summary: 'List incoming instant consultation requests for the practitioner' })
  @ApiResponse({ status: 200, description: 'Consultation requests returned' })
  async listIncomingConsultations(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CursorPaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.service.listDoctorConsultationRequests(user, query);
    return envelope(data, req);
  }

  @Post('consultation-requests/:id/accept')
  @UseGuards(FeatureFlagsGuard)
  @RequireFeatureFlag('instant_consultation')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Consultation request UUID' })
  @ApiOperation({ summary: 'Accept an instant consultation request atomically and book appointment' })
  @ApiResponse({ status: 200, description: 'Request accepted and appointment created' })
  @ApiResponse({ status: 409, description: 'Request expired or no longer actionable', type: ErrorResponseDto })
  async acceptConsultation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.service.acceptDoctorConsultationRequest(user, id, req.ip);
    return envelope(data, req);
  }

  @Post('consultation-requests/:id/decline')
  @UseGuards(FeatureFlagsGuard)
  @RequireFeatureFlag('instant_consultation')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Consultation request UUID' })
  @ApiOperation({ summary: 'Decline an instant consultation request' })
  @ApiResponse({ status: 200, description: 'Request declined' })
  async declineConsultation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeclineRequestDto,
    @Req() req: Request,
  ) {
    const data = await this.service.declineDoctorConsultationRequest(user, id, dto);
    return envelope(data, req);
  }

  @Get('appointment-requests')
  @UseGuards(FeatureFlagsGuard)
  @RequireFeatureFlag('appointments')
  @ApiOperation({ summary: 'List incoming slotless appointment time requests for the practitioner' })
  @ApiResponse({ status: 200, description: 'Appointment requests returned' })
  async listIncomingAppointmentRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CursorPaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.service.listDoctorAppointmentRequests(user, query);
    return envelope(data, req);
  }

  @Post('appointment-requests/:id/confirm')
  @UseGuards(FeatureFlagsGuard)
  @RequireFeatureFlag('appointments')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment request UUID' })
  @ApiOperation({ summary: 'Confirm a slotless appointment request and book appointment' })
  @ApiResponse({ status: 200, description: 'Appointment request confirmed' })
  async confirmAppointmentRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.service.confirmDoctorAppointmentRequest(user, id, req.ip);
    return envelope(data, req);
  }

  @Post('appointment-requests/:id/propose')
  @UseGuards(FeatureFlagsGuard)
  @RequireFeatureFlag('appointments')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment request UUID' })
  @ApiOperation({ summary: 'Propose an alternative time for a slotless appointment request' })
  @ApiResponse({ status: 200, description: 'Alternative time proposed' })
  async proposeAppointmentTime(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProposeAppointmentTimeDto,
    @Req() req: Request,
  ) {
    const data = await this.service.proposeDoctorAppointmentTime(user, id, dto);
    return envelope(data, req);
  }

  @Post('appointment-requests/:id/decline')
  @UseGuards(FeatureFlagsGuard)
  @RequireFeatureFlag('appointments')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment request UUID' })
  @ApiOperation({ summary: 'Decline a slotless appointment request' })
  @ApiResponse({ status: 200, description: 'Appointment request declined' })
  async declineAppointmentRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeclineRequestDto,
    @Req() req: Request,
  ) {
    const data = await this.service.declineDoctorAppointmentRequest(user, id, dto);
    return envelope(data, req);
  }
}

@ApiTags('Public Practitioner Directory')
@UseGuards(FeatureFlagsGuard)
@RequireFeatureFlag('instant_consultation')
@Controller('directory/practitioners')
export class DirectoryAvailabilityController {
  constructor(private readonly service: AvailabilityRequestsService) {}

  @Get('available-now')
  @ApiOperation({ summary: 'List approved practitioners currently online for instant consultation' })
  @ApiResponse({ status: 200, description: 'Online practitioners returned with computed current fee' })
  async availableNow(@Query() query: QueryAvailablePractitionersDto, @Req() req: Request) {
    const data = await this.service.listAvailableNow(query);
    return envelope(data, req);
  }
}

@ApiTags('Instant Consultation Requests')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, FeatureFlagsGuard, ProfileCompletionGuard)
@RequireFeatureFlag('instant_consultation')
@Roles('patient')
@Controller('consultation-requests')
export class ConsultationRequestsController {
  constructor(private readonly service: AvailabilityRequestsService) {}

  @Post()
  @RequireCompleteProfile('patient')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send an instant consultation request to an online practitioner' })
  @ApiResponse({ status: 201, description: 'Instant consultation request created' })
  @ApiResponse({ status: 409, description: 'Already have open request or doctor offline', type: ErrorResponseDto })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateConsultationRequestDto,
    @Req() req: Request,
  ) {
    const data = await this.service.createConsultationRequest(user, dto, req.ip);
    return envelope(data, req);
  }

  @Get('me')
  @ApiOperation({ summary: 'List patient instant consultation requests' })
  @ApiResponse({ status: 200, description: 'Consultation requests returned' })
  async listMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CursorPaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.service.listPatientConsultationRequests(user, query);
    return envelope(data, req);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Consultation request UUID' })
  @ApiOperation({ summary: 'Cancel a pending instant consultation request' })
  @ApiResponse({ status: 200, description: 'Consultation request cancelled' })
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.service.cancelPatientConsultationRequest(user, id);
    return envelope(data, req);
  }
}

@ApiTags('Slotless Appointment Requests')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, FeatureFlagsGuard, ProfileCompletionGuard)
@RequireFeatureFlag('appointments')
@Roles('patient')
@Controller('appointment-requests')
export class AppointmentRequestsController {
  constructor(private readonly service: AvailabilityRequestsService) {}

  @Post()
  @RequireCompleteProfile('patient')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Request an appointment without an existing slot' })
  @ApiResponse({ status: 201, description: 'Appointment time request created' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAppointmentRequestDto,
    @Req() req: Request,
  ) {
    const data = await this.service.createAppointmentRequest(user, dto, req.ip);
    return envelope(data, req);
  }

  @Get('me')
  @ApiOperation({ summary: 'List patient slotless appointment requests' })
  @ApiResponse({ status: 200, description: 'Appointment requests returned' })
  async listMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CursorPaginationQueryDto,
    @Req() req: Request,
  ) {
    const data = await this.service.listPatientAppointmentRequests(user, query);
    return envelope(data, req);
  }

  @Post(':id/accept-proposal')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment request UUID' })
  @ApiOperation({ summary: 'Accept a doctor-proposed alternative time and book appointment' })
  @ApiResponse({ status: 200, description: 'Proposal accepted and appointment booked' })
  async acceptProposal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.service.acceptProposedAppointmentTime(user, id, req.ip);
    return envelope(data, req);
  }

  @Post(':id/decline-proposal')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment request UUID' })
  @ApiOperation({ summary: 'Decline a doctor-proposed alternative time' })
  @ApiResponse({ status: 200, description: 'Proposal declined' })
  async declineProposal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.service.declineProposedAppointmentTime(user, id);
    return envelope(data, req);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment request UUID' })
  @ApiOperation({ summary: 'Cancel a pending slotless appointment request' })
  @ApiResponse({ status: 200, description: 'Appointment request cancelled' })
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.service.cancelPatientAppointmentRequest(user, id);
    return envelope(data, req);
  }
}
