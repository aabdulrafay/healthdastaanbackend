import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateOrganizationStatusDto {
  @ApiProperty({
    example: 'verified',
    description:
      'New status for the organization. Accepts: verified, rejected, suspended, pending (or approve, reject, suspend)',
    enum: ['verified', 'rejected', 'suspended', 'pending', 'approve', 'reject', 'suspend'],
  })
  @IsNotEmpty({ message: 'Status is required' })
  @IsIn(['verified', 'rejected', 'suspended', 'pending', 'approve', 'reject', 'suspend'], {
    message:
      'Status must be one of: verified, rejected, suspended, pending, approve, reject, suspend',
  })
  status: string;

  @ApiProperty({
    example: 'Valid IHRA healthcare operating license verified via portal',
    description: 'Administrative reason or justification for status change (min 5 chars)',
  })
  @IsString({ message: 'Reason must be a string' })
  @IsNotEmpty({ message: 'Reason is required' })
  @MinLength(5, { message: 'Reason must be at least 5 characters long' })
  @MaxLength(500, { message: 'Reason must not exceed 500 characters' })
  reason: string;
}
