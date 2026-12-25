import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { FeatureFlagsModule } from '../feature-flags';
import {
  AppointmentsController,
  DirectorySlotsController,
  OrgAppointmentsController,
  PractitionersAppointmentsController,
} from './appointments.controller';
import {
  AppointmentRequestsController,
  ConsultationRequestsController,
  DirectoryAvailabilityController,
  PractitionerAvailabilityController,
} from './availability-requests.controller';
import { AppointmentsRepository } from './appointments.repository';
import { AppointmentsService } from './appointments.service';
import { AvailabilityRequestsService } from './availability-requests.service';
import { PaymentsModule } from '../payments/payments.module';
import { AuthModule } from '../auth/auth.module';
import { ProfileCompletionGuard } from 'src/common/guards/profile-completion.guard';

@Module({
  imports: [AuditModule, FeatureFlagsModule, AuthModule, PaymentsModule],
  controllers: [
    AppointmentsController,
    PractitionersAppointmentsController,
    OrgAppointmentsController,
    DirectorySlotsController,
    PractitionerAvailabilityController,
    DirectoryAvailabilityController,
    ConsultationRequestsController,
    AppointmentRequestsController,
  ],
  providers: [
    AppointmentsService,
    AvailabilityRequestsService,
    AppointmentsRepository,
    ProfileCompletionGuard,
  ],
  exports: [AppointmentsService, AvailabilityRequestsService],
})
export class AppointmentsModule {}
