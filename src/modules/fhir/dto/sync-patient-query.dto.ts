import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class SyncPatientQueryDto {
  @ApiPropertyOptional({
    description: 'Originating Organization UUID for multi-tenant context',
    example: '00000000-0000-0000-0000-000000000001',
  })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;
}
