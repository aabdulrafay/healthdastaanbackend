import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ConsentGranteeType,
  ConsentDataType,
  ConsentPurpose,
  ConsentStatus,
  ActorType,
  AuditOutcome,
} from '@prisma/client';

export class GranteeDetailsDto {
  @ApiProperty({ description: 'Grantee UUID', example: 'd3b07384-d113-494b-9c8e-aa8939a06f33' })
  id: string;

  @ApiProperty({ description: 'Display name of grantee', example: 'Dr. John Doe' })
  name: string;

  @ApiPropertyOptional({ description: 'Category or specialty', example: 'Cardiology' })
  category?: string;

  @ApiPropertyOptional({ description: 'Organization type', example: 'hospital' })
  type?: string;

  @ApiPropertyOptional({ description: 'Physical address', example: '123 Medical Center Way' })
  address?: string;

  @ApiPropertyOptional({ description: 'Contact phone', example: '+15551234567' })
  contactNumber?: string;
}

export class ConsentResponseDto {
  @ApiProperty({ example: 'b567dca4-5779-4d69-b57d-f633cefc5325' })
  id: string;

  @ApiProperty({ example: '85834914-16a7-47b1-9f93-017e8d6415f6' })
  patientId: string;

  @ApiProperty({ enum: ConsentGranteeType, example: ConsentGranteeType.practitioner })
  granteeType: ConsentGranteeType;

  @ApiProperty({ example: 'd3b07384-d113-494b-9c8e-aa8939a06f33' })
  granteeId: string;

  @ApiProperty({ enum: ConsentDataType, example: ConsentDataType.all })
  dataType: ConsentDataType;

  @ApiProperty({ enum: ConsentPurpose, example: ConsentPurpose.treatment })
  purpose: ConsentPurpose;

  @ApiProperty({ enum: ConsentStatus, example: ConsentStatus.active })
  status: ConsentStatus;

  @ApiProperty({ example: '2026-11-16T18:00:00.000Z' })
  periodStart: Date;

  @ApiProperty({ example: '2027-11-16T18:00:00.000Z' })
  periodEnd: Date;

  @ApiProperty({ example: '2026-11-16T18:00:00.000Z' })
  grantedAt: Date;

  @ApiPropertyOptional({ example: null })
  withdrawnAt?: Date | null;

  @ApiPropertyOptional({ example: 'Clinical evaluation consent' })
  notes?: string | null;

  @ApiProperty({ example: '2026-11-16T18:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-11-16T18:00:00.000Z' })
  updatedAt: Date;

  @ApiPropertyOptional({ type: () => GranteeDetailsDto })
  granteeDetails?: GranteeDetailsDto | null;
}

export class PaginationMetaDto {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ example: 42 })
  total: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AccessLogEntryDto {
  @ApiProperty({ example: 'e713600f-8bfe-49bb-86e0-994df58d6e32' })
  id: string;

  @ApiProperty({ enum: ActorType, example: ActorType.user })
  actorType: ActorType;

  @ApiPropertyOptional({ example: '85834914-16a7-47b1-9f93-017e8d6415f6' })
  actorUserId?: string | null;

  @ApiPropertyOptional({ example: '85834914-16a7-47b1-9f93-017e8d6415f6' })
  patientId?: string | null;

  @ApiPropertyOptional({ example: null })
  orgId?: string | null;

  @ApiProperty({ example: 'consent.grant' })
  actionCode: string;

  @ApiProperty({ example: 'Consent' })
  resourceType: string;

  @ApiPropertyOptional({ example: 'b567dca4-5779-4d69-b57d-f633cefc5325' })
  resourceId?: string | null;

  @ApiProperty({ enum: AuditOutcome, example: AuditOutcome.granted })
  outcome: AuditOutcome;

  @ApiPropertyOptional({ example: null })
  reason?: string | null;

  @ApiPropertyOptional({ example: '127.0.0.1' })
  ipAddress?: string | null;

  @ApiPropertyOptional({ example: 'Mozilla/5.0' })
  userAgent?: string | null;

  @ApiPropertyOptional({ example: 'req-uuid' })
  requestId?: string | null;

  @ApiPropertyOptional({ example: {} })
  metadata?: Record<string, unknown> | null;

  @ApiProperty({ example: '2026-11-16T18:00:00.000Z' })
  timestamp: Date;
}
