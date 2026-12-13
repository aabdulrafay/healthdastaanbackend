import { ApiProperty } from '@nestjs/swagger';
import { Equals, IsString, Length } from 'class-validator';

export class RecordPmdcCheckDto {
  @ApiProperty({
    enum: [true],
    description: 'Confirm the PMDC registration was manually checked on the public register.',
  })
  @Equals(true)
  checked: true;

  @ApiProperty({ minLength: 10, maxLength: 1000 })
  @IsString()
  @Length(10, 1000)
  reason: string;
}
