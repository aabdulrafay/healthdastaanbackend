import { Module } from '@nestjs/common';
import {
  PractitionersController,
  DirectoryController,
} from './practitioners.controller';
import { PractitionersService } from './practitioners.service';

@Module({
  controllers: [PractitionersController, DirectoryController],
  providers: [PractitionersService],
  exports: [PractitionersService],
})
export class PractitionersModule {}
