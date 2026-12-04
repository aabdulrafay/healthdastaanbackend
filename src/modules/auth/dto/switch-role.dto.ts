import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { UserRole } from '@prisma/client';
import { RequireAtLeastOne } from 'src/common/validators';

@RequireAtLeastOne(['role', 'targetRole'], {
  message: 'Either role or targetRole must be provided',
})
export class SwitchRoleDto {
  @ApiPropertyOptional({
    enum: UserRole,
    example: UserRole.practitioner,
    description: 'Target role to activate for the current session',
  })
  @IsOptional()
  @IsEnum(UserRole, { message: 'role must be a valid UserRole' })
  role?: UserRole;

  @ApiPropertyOptional({
    enum: UserRole,
    example: UserRole.practitioner,
    description: 'Alias for target role to activate',
  })
  @IsOptional()
  @IsEnum(UserRole, { message: 'targetRole must be a valid UserRole' })
  targetRole?: UserRole;
}
