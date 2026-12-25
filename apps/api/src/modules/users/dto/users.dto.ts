import { ApiHideProperty, ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import { ROLES, type Role } from '@repo/contracts';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';
import { PageQueryDto, SortField, type SortValue } from '#/common/requests/index.js';
import { AUTH_PROVIDERS, type AuthProvider } from '../../auth/auth.model.js';
import { EmailField, NewPasswordField } from '../../auth/dto/fields.js';
import {
  EMPLOYEE_ROLES,
  USER_SORT_FIELDS,
  USER_STATUSES,
  type EmployeeRole,
  type UserSortField,
  type UserStatus,
} from '../users.model.js';
import type { AdminUser } from '../users.service.js';
import {
  AtLeastOneOf,
  FullNameRules,
  LowerCase,
  MayBeAbsent,
  NoNulCharacter,
  ProfileFieldsDto,
  Trimmed,
} from './fields.js';

const SEARCH_MAX_LENGTH = 100;
const REASON_MAX_LENGTH = 500;

export class ListUsersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: SEARCH_MAX_LENGTH })
  @MayBeAbsent()
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(SEARCH_MAX_LENGTH)
  @NoNulCharacter()
  q?: string;

  @ApiPropertyOptional({ type: String, enum: ROLES })
  @MayBeAbsent()
  @IsIn(ROLES)
  role?: Role;

  @ApiPropertyOptional({ type: String, enum: USER_STATUSES })
  @MayBeAbsent()
  @IsIn(USER_STATUSES)
  status?: UserStatus;

  @ApiPropertyOptional({ type: Boolean })
  @MayBeAbsent()
  // `Boolean('false')` is true, so only the two exact strings are read.
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  emailVerified?: boolean;

  @SortField(USER_SORT_FIELDS, ['createdAt:desc'])
  sort: SortValue<UserSortField>[] = ['createdAt:desc'];
}

@ApiSchema({ name: 'CreateUserRequest' })
export class CreateUserDto {
  @EmailField()
  email!: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: 100 })
  @FullNameRules()
  fullName!: string;

  @ApiProperty({ type: String, enum: EMPLOYEE_ROLES })
  @IsIn(EMPLOYEE_ROLES)
  role!: EmployeeRole;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    description: 'Required for staff and managers. Omit for admins.',
  })
  @MayBeAbsent()
  @LowerCase()
  @IsUUID()
  cinemaId?: string;

  @NewPasswordField('Password')
  password!: string;
}

@ApiSchema({ name: 'ResetUserPasswordRequest' })
export class ResetUserPasswordDto {
  @NewPasswordField('Password')
  newPassword!: string;
}

@ApiSchema({ name: 'UpdateUserRequest' })
export class UpdateUserDto extends ProfileFieldsDto {
  @ApiPropertyOptional({ type: String, description: 'A new email counts as verified.' })
  @MayBeAbsent()
  @EmailField()
  email?: string;

  @ApiHideProperty()
  @AtLeastOneOf('fullName', 'email', 'phone', 'dateOfBirth')
  readonly body?: undefined;
}

@ApiSchema({ name: 'ChangeUserCinemaRequest' })
export class ChangeUserCinemaDto {
  @ApiProperty({ type: String, format: 'uuid' })
  @LowerCase()
  @IsUUID()
  cinemaId!: string;
}

@ApiSchema({ name: 'ChangeUserRoleRequest' })
export class ChangeUserRoleDto {
  @ApiProperty({ type: String, enum: ROLES })
  @IsIn(ROLES)
  role!: Role;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    description:
      'Required when entering a cinema role. Omit to keep the current cinema between staff and manager, or clear it for admin/customer.',
  })
  @MayBeAbsent()
  @LowerCase()
  @IsUUID()
  cinemaId?: string;
}

/** The body may be left out. */
@ApiSchema({ name: 'BanUserRequest' })
export class BanUserDto {
  @ApiPropertyOptional({
    type: String,
    maxLength: REASON_MAX_LENGTH,
    description: 'Kept in the audit log. The user does not see it.',
  })
  @MayBeAbsent()
  // A blank reason counts as no reason.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @MaxLength(REASON_MAX_LENGTH)
  @NoNulCharacter()
  reason?: string;
}

@ApiSchema({ name: 'UserAdmin' })
export class UserAdminDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'email' })
  email!: string;

  @ApiProperty({ type: String })
  fullName!: string;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  dateOfBirth!: string | null;

  @ApiProperty({ type: String, enum: ROLES })
  role!: Role;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  cinemaId!: string | null;

  @ApiProperty({ type: String, enum: USER_STATUSES })
  status!: UserStatus;

  @ApiProperty({ type: Boolean })
  emailVerified!: boolean;

  @ApiProperty({ type: Boolean })
  hasPassword!: boolean;

  @ApiProperty({
    type: String,
    enum: AUTH_PROVIDERS,
    isArray: true,
    example: ['google', 'password'],
  })
  providers!: AuthProvider[];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  static from(user: AdminUser): UserAdminDto {
    return Object.assign(new UserAdminDto(), {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      dateOfBirth: user.dateOfBirth,
      role: user.role,
      cinemaId: user.cinemaId,
      status: user.status,
      emailVerified: user.emailVerifiedAt !== null,
      hasPassword: user.providers.includes('password'),
      providers: user.providers,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    });
  }
}
