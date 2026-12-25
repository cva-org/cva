import { Module } from '@nestjs/common';
import { AuditActors } from '../audit-logs/ports/audit-actors.js';
import { AccessScopes } from '../auth/ports/access-scopes.js';
import { AuthUsers } from '../auth/ports/auth-users.js';
import { CinemaEmployees } from '../cinemas/ports/cinema-employees.js';
import { AccessScopesReader } from './access-scopes.reader.js';
import { AuditActorsReader } from './audit-actors.reader.js';
import { CinemaEmployeesReader } from './cinema-employees.reader.js';
import { UsersRepository } from './users.repository.js';

/** User data for other modules. Depends only on the database. */
@Module({
  providers: [
    UsersRepository,
    { provide: AuthUsers, useExisting: UsersRepository },
    { provide: AccessScopes, useClass: AccessScopesReader },
    { provide: AuditActors, useClass: AuditActorsReader },
    { provide: CinemaEmployees, useClass: CinemaEmployeesReader },
  ],
  exports: [UsersRepository, AuthUsers, AccessScopes, AuditActors, CinemaEmployees],
})
export class UsersDataModule {}
