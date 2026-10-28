import { Module, forwardRef } from '@nestjs/common';
import { DatabaseModule } from 'src/database/database.module';
import { AdminRepository } from './admin.repository';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { AuditModule } from '../audit/audit.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { OrganizationsModule } from '../organizations/organizations.module';

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    FeatureFlagsModule,
    forwardRef(() => OrganizationsModule),
  ],
  controllers: [AdminController],
  providers: [AdminRepository, AdminService],
  exports: [AdminService, AdminRepository],
})
export class AdminModule {}

