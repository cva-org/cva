import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CinemasDataModule } from '../cinemas/cinemas-data.module.js';
import { AdminUsersController } from './admin-users.controller.js';
import { EmailChangeService } from './email-change.service.js';
import { MeController } from './me.controller.js';
import { ProfileService } from './profile.service.js';
import { UserAdminService } from './user-admin.service.js';
import { UsersDataModule } from './users-data.module.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [UsersDataModule, AuditLogsModule, CinemasDataModule, AuthModule],
  controllers: [AdminUsersController, MeController],
  providers: [UsersService, UserAdminService, ProfileService, EmailChangeService],
})
export class UsersModule {}
