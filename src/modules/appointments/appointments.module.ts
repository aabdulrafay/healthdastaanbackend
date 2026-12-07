import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { FeatureFlagsModule } from '../feature-flags';
import {
  AppointmentsController,
  DirectorySlotsController,
  PractitionersAppointmentsController,
} from './appointments.controller';
import { AppointmentsRepository } from './appointments.repository';
import { AppointmentsService } from './appointments.service';

@Module({
  imports: [AuditModule, FeatureFlagsModule],
  controllers: [
    AppointmentsController,
    PractitionersAppointmentsController,
    DirectorySlotsController,
  ],
  providers: [AppointmentsService, AppointmentsRepository],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
