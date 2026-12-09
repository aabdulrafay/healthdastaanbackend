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
import { AuthModule } from '../auth/auth.module';
import { ProfileCompletionGuard } from 'src/common/guards/profile-completion.guard';

@Module({
  imports: [AuditModule, FeatureFlagsModule, AuthModule],
  controllers: [
    AppointmentsController,
    PractitionersAppointmentsController,
    DirectorySlotsController,
  ],
  providers: [AppointmentsService, AppointmentsRepository, ProfileCompletionGuard],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
