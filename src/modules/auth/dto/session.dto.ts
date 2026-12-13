import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

export class SessionStatusDto {
  @ApiProperty({ example: 899 })
  remainingSeconds: number;

  @ApiProperty({ type: Number, nullable: true, example: 899 })
  idleRemainingSeconds: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 28799 })
  maxAgeRemainingSeconds: number | null;
}

export class SessionInfoDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: String, nullable: true, description: 'Browser or device user-agent label' })
  device: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  lastActiveAt: Date;

  @ApiProperty()
  current: boolean;
}

export class SessionRevocationDto {
  @ApiProperty({ example: 1 })
  revokedCount: number;
}

export class RevokeAdminSessionsDto {
  @ApiProperty({ minLength: 1, maxLength: 500 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 500)
  reason: string;
}
