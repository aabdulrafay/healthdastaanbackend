import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AppointmentStatus, AppointmentType, PaymentMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateSlotItemDto {
  @ApiProperty({ example: '2026-12-10T09:00:00.000Z', description: 'Slot start timestamp (ISO 8601 UTC)' })
  @IsISO8601()
  startTime!: string;

  @ApiProperty({ example: '2026-12-10T09:30:00.000Z', description: 'Slot end timestamp (ISO 8601 UTC)' })
  @IsISO8601()
  endTime!: string;

  @ApiPropertyOptional({ enum: AppointmentType, default: AppointmentType.in_person })
  @IsOptional()
  @IsEnum(AppointmentType)
  slotType?: AppointmentType;

  @ApiPropertyOptional({
    example: 'https://meet.jit.si/healthdastaan-room-123',
    description: 'Optional consultation link for online slots only',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  meetingLink?: string;

  @ApiPropertyOptional({ description: 'Target organization UUID for doctors with multiple affiliations' })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;
}

export class CreateSlotsDto {
  @ApiPropertyOptional({
    type: [CreateSlotItemDto],
    description: 'Bulk list of availability slots to create',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateSlotItemDto)
  slots?: CreateSlotItemDto[];

  @ApiPropertyOptional({
    example: '2026-12-10T09:00:00.000Z',
    description: 'Single-slot start timestamp (ISO 8601 UTC) when not using slots[]',
  })
  @IsOptional()
  @IsISO8601()
  startTime?: string;

  @ApiPropertyOptional({
    example: '2026-12-10T09:30:00.000Z',
    description: 'Single-slot end timestamp (ISO 8601 UTC) when not using slots[]',
  })
  @IsOptional()
  @IsISO8601()
  endTime?: string;

  @ApiPropertyOptional({ enum: AppointmentType, default: AppointmentType.in_person })
  @IsOptional()
  @IsEnum(AppointmentType)
  slotType?: AppointmentType;

  @ApiPropertyOptional({
    example: 'https://meet.jit.si/healthdastaan-room-123',
    description: 'Optional consultation link for online slots only',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  meetingLink?: string;

  @ApiPropertyOptional({ description: 'Target organization UUID for doctors with multiple affiliations' })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;
}

export class QuerySlotsDto {
  @ApiPropertyOptional({ example: '2026-12-10T00:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-17T23:59:59.000Z' })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 50, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class CreateAppointmentDto {
  @ApiPropertyOptional({ enum: PaymentMethod, description: 'Online checkout is test mode only.' })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiProperty({ format: 'uuid', description: 'Availability slot UUID to book' })
  @IsUUID('4')
  slotId!: string;

  @ApiProperty({ example: 'Follow-up for blood pressure and sleep review' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(1000)
  reason!: string;
}

export class QueryDoctorAppointmentsDto {
  @ApiPropertyOptional({ example: '2026-12-10T00:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-17T23:59:59.000Z' })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({ enum: AppointmentStatus })
  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 20, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class QueryPatientAppointmentsDto {
  @ApiPropertyOptional({ enum: AppointmentStatus })
  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;

  @ApiPropertyOptional({ example: '2026-12-10T00:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-17T23:59:59.000Z' })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 20, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CancelAppointmentDto {
  @ApiProperty({ example: 'Need to reschedule due to travel' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class RescheduleAppointmentDto {
  @ApiProperty({ description: 'New available slot UUID' })
  @IsUUID()
  newSlotId!: string;

  @ApiPropertyOptional({ example: 'Patient requested afternoon slot' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class FrontDeskBookAppointmentDto {
  @ApiPropertyOptional({ description: 'Organization UUID' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiProperty({ description: 'Available slot UUID' })
  @IsUUID()
  slotId!: string;

  @ApiPropertyOptional({ description: 'Patient UUID' })
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @ApiPropertyOptional({ description: 'Patient email if patientId is omitted' })
  @IsOptional()
  @IsString()
  patientEmail?: string;

  @ApiPropertyOptional({ description: 'Visit reason (non-clinical administrative note)' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({ description: 'Optional organization service UUID' })
  @IsOptional()
  @IsUUID()
  serviceId?: string;
}

export class QueryOrgAppointmentsDto {
  @ApiPropertyOptional({ description: 'Organization UUID' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiPropertyOptional({ enum: AppointmentStatus })
  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 20, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CompleteAppointmentDto {
  @ApiPropertyOptional({ example: 'Consultation completed; vitals reviewed and advice given.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ enum: ['online', 'offline'], description: 'Optional next availability status after completing an instant consultation' })
  @IsOptional()
  @IsIn(['online', 'offline'])
  nextAvailabilityStatus?: 'online' | 'offline';
}

export class UpdateAvailabilityDto {
  @ApiProperty({ enum: ['online', 'offline'] })
  @IsIn(['online', 'offline'])
  status!: 'online' | 'offline';
}

export class QueryAvailablePractitionersDto {
  @ApiPropertyOptional({ example: 'psychiatrist' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ enum: ['online', 'in_person', 'both'] })
  @IsOptional()
  @IsIn(['online', 'in_person', 'both'])
  serviceMode?: 'online' | 'in_person' | 'both';

  @ApiPropertyOptional({ example: 'Ayesha' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ example: 20, default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100, { message: 'limit cannot exceed 100 (PAGINATION_LIMIT_EXCEEDED)' })
  limit?: number = 20;
}

export class CreateConsultationRequestDto {
  @ApiProperty({ description: 'Approved online practitioner UUID' })
  @IsUUID('4')
  practitionerId!: string;

  @ApiPropertyOptional({ enum: AppointmentType, default: AppointmentType.online })
  @IsOptional()
  @IsEnum(AppointmentType)
  appointmentType?: AppointmentType;

  @ApiPropertyOptional({ example: 'Need urgent follow-up for anxiety medication side effects' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class DeclineRequestDto {
  @ApiPropertyOptional({ example: 'In a scheduled session right now' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateAppointmentRequestDto {
  @ApiProperty({ description: 'Approved practitioner UUID' })
  @IsUUID('4')
  practitionerId!: string;

  @ApiProperty({ example: '2026-12-25T15:00:00.000Z', description: 'Preferred start timestamp (ISO 8601 UTC, >= 2 hours in future)' })
  @IsISO8601()
  requestedStartTime!: string;

  @ApiPropertyOptional({ enum: AppointmentType, default: AppointmentType.online })
  @IsOptional()
  @IsEnum(AppointmentType)
  appointmentType?: AppointmentType;

  @ApiPropertyOptional({ example: 'Prefer evening consultation after work' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ProposeAppointmentTimeDto {
  @ApiProperty({ example: '2026-12-25T16:00:00.000Z', description: 'Proposed start timestamp (ISO 8601 UTC, >= 2 hours in future)' })
  @IsISO8601()
  proposedStartTime!: string;

  @ApiPropertyOptional({ example: 'Available one hour later' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
