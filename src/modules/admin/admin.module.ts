import { Module } from '@nestjs/common';
import { DatabaseModule } from 'src/database/database.module';
import { AdminRepository } from './admin.repository';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { AuditModule } from '../audit/audit.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';

@Module({
  imports: [DatabaseModule, AuditModule, FeatureFlagsModule],
  controllers: [AdminController],
  providers: [AdminRepository, AdminService],
  exports: [AdminService, AdminRepository],
})
export class AdminModule {}

