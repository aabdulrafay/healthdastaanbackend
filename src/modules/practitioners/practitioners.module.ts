import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  PractitionersController,
  DirectoryController,
} from './practitioners.controller';
import { PractitionersService } from './practitioners.service';

@Module({
  imports: [ConfigModule],
  controllers: [PractitionersController, DirectoryController],
  providers: [PractitionersService],
  exports: [PractitionersService],
})
export class PractitionersModule {}
