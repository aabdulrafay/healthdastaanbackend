import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum TargetUserStatus {
  active = 'active',
  suspended = 'suspended',
  blocked = 'blocked',
}

export class UpdateUserStatusDto {
  @ApiProperty({
    enum: TargetUserStatus,
    example: TargetUserStatus.blocked,
    description: 'Target user status: active, suspended, or blocked',
  })
  @IsNotEmpty()
  @IsEnum(TargetUserStatus)
  status: TargetUserStatus;

  @ApiPropertyOptional({
    example: 'Violation of Terms of Service (spamming requests)',
    description: 'Reason for suspension or blocking',
  })
  @IsOptional()
  @IsString()
  reason?: string;
}

