import { Module } from '@nestjs/common';
import { DatabaseModule } from 'src/database/database.module';
import { AuditModule } from '../audit/audit.module';
import { ProfileChangesController } from './profile-changes.controller';
import { ProfileChangesService } from './profile-changes.service';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [ProfileChangesController],
  providers: [ProfileChangesService],
})
export class ProfileChangesModule {}
