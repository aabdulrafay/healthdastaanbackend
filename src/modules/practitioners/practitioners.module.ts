import { Module, forwardRef } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  PractitionersController,
  DirectoryController,
} from './practitioners.controller';
import { PractitionersService } from './practitioners.service';
import { OrganizationsModule } from '../organizations/organizations.module';

@Module({
  imports: [ConfigModule, forwardRef(() => OrganizationsModule)],
  controllers: [PractitionersController, DirectoryController],
  providers: [PractitionersService],
  exports: [PractitionersService],
})
export class PractitionersModule {}
