import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedUser, CurrentUser } from 'src/common/decorators/current-user.decorator';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { ProfileCompletionGuard } from 'src/common/guards/profile-completion.guard';
import { envelope } from 'src/common/utils/envelope.util';
import { RequireCompleteProfile } from 'src/common/decorators/require-complete-profile.decorator';
import { FeatureFlagsGuard, RequireFeatureFlag } from '../feature-flags';
import { AppointmentsService } from './appointments.service';
import {
  CancelAppointmentDto,
  CompleteAppointmentDto,
  CreateAppointmentDto,
  CreateSlotsDto,
  FrontDeskBookAppointmentDto,
  QueryDoctorAppointmentsDto,
  QueryOrgAppointmentsDto,
  QueryPatientAppointmentsDto,
  QuerySlotsDto,
  RescheduleAppointmentDto,
} from './dto';

@ApiTags('Appointments')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, FeatureFlagsGuard, ProfileCompletionGuard)
@RequireFeatureFlag('appointments')
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Post()
  @Roles('patient')
  @RequireCompleteProfile('patient')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Book an available practitioner slot atomically' })
  @ApiResponse({ status: 201, description: 'Appointment booked successfully' })
  @ApiResponse({ status: 400, description: 'Invalid slot or past time', type: ErrorResponseDto })
  @ApiResponse({ status: 403, description: 'Patient role required or practitioner unapproved', type: ErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Slot not found', type: ErrorResponseDto })
  @ApiResponse({ status: 409, description: 'Slot already booked (SLOT_ALREADY_BOOKED)', type: ErrorResponseDto })
  async book(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAppointmentDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.bookAppointment(user, dto, req.ip);
    return envelope(data, req);
  }

  @Get('me')
  @Roles('patient')
  @ApiOperation({ summary: 'List own patient appointments' })
  @ApiResponse({ status: 200, description: 'Paginated patient appointments returned' })
  @ApiResponse({ status: 403, description: 'Patient role required', type: ErrorResponseDto })
  async listMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPatientAppointmentsDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.listPatientAppointments(user, query);
    return envelope(data, req);
  }

  @Post(':id/cancel')
  @Roles('patient', 'practitioner', 'org_staff', 'org_owner', 'org_admin', 'org_front_desk')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment UUID' })
  @ApiOperation({ summary: 'Cancel an appointment before its start time and release the slot' })
  @ApiResponse({ status: 200, description: 'Appointment cancelled and slot released' })
  @ApiResponse({
    status: 400,
    description: 'Appointment is not cancellable (APPOINTMENT_NOT_CANCELLABLE) or missing reason',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 403, description: 'Not the owning patient or assigned doctor', type: ErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Appointment not found', type: ErrorResponseDto })
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelAppointmentDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.cancelAppointment(user, id, dto, req.ip);
    return envelope(data, req);
  }

  @Post(':id/complete')
  @Roles('practitioner', 'org_staff', 'org_owner', 'org_admin', 'org_front_desk')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment UUID' })
  @ApiOperation({
    summary: 'Mark an appointment fulfilled after start time, creating a linked Encounter and queueing FHIR sync',
  })
  @ApiResponse({ status: 200, description: 'Appointment completed and Encounter created' })
  @ApiResponse({
    status: 400,
    description: 'Appointment cannot be completed yet or is inactive (APPOINTMENT_NOT_COMPLETABLE)',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 403, description: 'Assigned approved doctor or clinic staff required', type: ErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Appointment not found', type: ErrorResponseDto })
  async complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteAppointmentDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.completeAppointment(user, id, dto, req.ip);
    return envelope(data, req);
  }

  @Post(':id/arrive')
  @Roles('org_staff', 'org_owner', 'org_admin', 'org_front_desk')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment UUID' })
  @ApiOperation({ summary: 'Mark a booked appointment as arrived at the clinic front desk' })
  async arrive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.arriveAppointment(user, id, req.ip);
    return envelope(data, req);
  }

  @Post(':id/no-show')
  @Roles('practitioner', 'org_staff', 'org_owner', 'org_admin', 'org_front_desk')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment UUID' })
  @ApiOperation({ summary: 'Mark a booked or arrived appointment as no-show' })
  async noShow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.noShowAppointment(user, id, req.ip);
    return envelope(data, req);
  }

  @Post(':id/reschedule')
  @Roles('patient', 'practitioner', 'org_staff', 'org_owner', 'org_admin', 'org_front_desk')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Appointment UUID' })
  @ApiOperation({ summary: 'Reschedule an active appointment to another open clinic slot' })
  async reschedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleAppointmentDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.rescheduleAppointment(user, id, dto, req.ip);
    return envelope(data, req);
  }
}

@ApiTags('Clinic & Front-Desk Scheduling')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, FeatureFlagsGuard)
  @Roles('org_staff', 'org_owner', 'org_admin', 'org_front_desk', 'practitioner')
@RequireFeatureFlag('appointments')
@Controller('organizations/me')
export class OrgAppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get('slots')
  @ApiOperation({ summary: 'List clinic availability slots across practitioners (paginated)' })
  async listClinicSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryOrgAppointmentsDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.listOrgSlots(user, query);
    return envelope(data, req);
  }

  @Get('appointments')
  @ApiOperation({ summary: 'List clinic appointments without clinical records (paginated)' })
  async listClinicAppointments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryOrgAppointmentsDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.listOrgAppointments(user, query);
    return envelope(data, req);
  }

  @Post('appointments')
  @Roles('org_staff', 'org_owner', 'org_admin', 'org_front_desk')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Book a patient into a clinic slot via front desk' })
  async bookClinicAppointment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: FrontDeskBookAppointmentDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.bookClinicAppointment(user, dto, req.ip);
    return envelope(data, req);
  }

  @Post('slots')
  @Roles('org_staff', 'org_owner', 'org_admin', 'org_front_desk')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create clinic availability slots for an affiliated doctor via front desk' })
  async createClinicSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSlotsDto & { practitionerRoleId?: string; practitionerId?: string },
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.createOrgSlots(user, dto, req.ip);
    return envelope(data, req);
  }

  @Delete('slots/:id')
  @Roles('org_staff', 'org_owner', 'org_admin', 'org_front_desk')
  @ApiParam({ name: 'id', description: 'Availability slot UUID' })
  @ApiOperation({ summary: 'Withdraw an unbooked clinic availability slot via front desk' })
  async deleteClinicSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.deleteOrgSlot(user, id, req.ip);
    return envelope(data, req);
  }
}

@ApiTags('Practitioner Schedule & Appointments')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, FeatureFlagsGuard, ProfileCompletionGuard)
@Roles('practitioner')
@RequireFeatureFlag('appointments')
@Controller('practitioners/me')
export class PractitionersAppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Post('slots')
  @RequireCompleteProfile('practitioner')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create one or many non-overlapping future availability slots' })
  @ApiResponse({ status: 201, description: 'Availability slots created' })
  @ApiResponse({ status: 400, description: 'Invalid or past slot window', type: ErrorResponseDto })
  @ApiResponse({ status: 403, description: 'Approved practitioner role required', type: ErrorResponseDto })
  @ApiResponse({ status: 409, description: 'Overlapping slot (SLOT_OVERLAP)', type: ErrorResponseDto })
  async createSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSlotsDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.createMySlots(user, dto, req.ip);
    return envelope(data, req);
  }

  @Get('slots')
  @ApiOperation({ summary: 'List own availability slots within optional date range' })
  @ApiResponse({ status: 200, description: 'Paginated practitioner availability slots' })
  @ApiResponse({ status: 403, description: 'Approved practitioner role required', type: ErrorResponseDto })
  async listSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QuerySlotsDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.listMySlots(user, query);
    return envelope(data, req);
  }

  @Delete('slots/:id')
  @ApiParam({ name: 'id', description: 'Availability slot UUID' })
  @ApiOperation({ summary: 'Delete an unbooked availability slot' })
  @ApiResponse({ status: 200, description: 'Availability slot deleted' })
  @ApiResponse({ status: 403, description: 'Slot belongs to another practitioner', type: ErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Slot not found', type: ErrorResponseDto })
  @ApiResponse({ status: 409, description: 'Slot is already booked (SLOT_ALREADY_BOOKED)', type: ErrorResponseDto })
  async deleteSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.deleteMySlot(user, id, req.ip);
    return envelope(data, req);
  }

  @Get('appointments')
  @ApiOperation({ summary: 'List assigned practitioner appointments within optional date range and status' })
  @ApiResponse({ status: 200, description: 'Paginated practitioner appointments' })
  @ApiResponse({ status: 403, description: 'Approved practitioner role required', type: ErrorResponseDto })
  async listMyAppointments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryDoctorAppointmentsDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.listDoctorAppointments(user, query);
    return envelope(data, req);
  }
}

@ApiTags('Public Practitioner Directory')
@UseGuards(FeatureFlagsGuard)
@RequireFeatureFlag('appointments')
@Controller('directory/practitioners')
export class DirectorySlotsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get(':id/slots')
  @ApiParam({ name: 'id', description: 'Practitioner UUID' })
  @ApiOperation({ summary: 'List free future availability slots with computed fee and day/night band' })
  @ApiResponse({ status: 200, description: 'Paginated free future slots with fee and feeBand' })
  @ApiResponse({ status: 404, description: 'Approved practitioner not found', type: ErrorResponseDto })
  async listPublicSlots(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QuerySlotsDto,
    @Req() req: Request,
  ) {
    const data = await this.appointmentsService.listPublicDoctorSlots(id, query);
    return envelope(data, req);
  }
}
