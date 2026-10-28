import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateOrganizationStatusDto {
  @ApiProperty({
    example: 'verified',
    description: 'New status for the organization. Accepts: verified, rejected, suspended (or approve, reject, suspend)',
    enum: ['verified', 'rejected', 'suspended', 'approve', 'reject', 'suspend'],
  })
  @IsNotEmpty({ message: 'Status is required' })
  @IsIn(['verified', 'rejected', 'suspended', 'approve', 'reject', 'suspend'], {
    message: 'Status must be one of: verified, rejected, suspended, approve, reject, suspend',
  })
  status: string;

  @ApiPropertyOptional({
    example: 'Valid IHRA healthcare operating license verified via portal',
    description: 'Administrative reason or justification for status change',
  })
  @IsOptional()
  @IsString({ message: 'Reason must be a string' })
  @MaxLength(500, { message: 'Reason must not exceed 500 characters' })
  reason?: string;
}

