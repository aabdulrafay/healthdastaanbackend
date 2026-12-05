import { IsEnum, IsNotEmpty, IsString, MinLength, ValidateIf } from 'class-validator';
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
  @IsNotEmpty({ message: 'status is required' })
  @IsEnum(TargetUserStatus, { message: 'status must be active, suspended, or blocked' })
  status: TargetUserStatus;

  @ApiPropertyOptional({
    example: 'Violation of Terms of Service (spamming requests)',
    description: 'Mandatory reason when status is suspended or blocked',
  })
  @ValidateIf(
    (o) => o.status === TargetUserStatus.blocked || o.status === TargetUserStatus.suspended,
  )
  @IsNotEmpty({ message: 'A reason is required when suspending or blocking a user account' })
  @IsString()
  @MinLength(5, { message: 'Reason must be at least 5 characters long' })
  reason?: string;
}
