import { ApiHideProperty, ApiProperty, ApiSchema } from '@nestjs/swagger';
import { ROLES, type Role } from '@repo/contracts';
import { EmailField, OtpCodeField } from '../../auth/dto/fields.js';
import type { User } from '../users.model.js';
import { AtLeastOneOf, ProfileFieldsDto } from './fields.js';

@ApiSchema({ name: 'UpdateMeRequest' })
export class UpdateMeDto extends ProfileFieldsDto {
  @ApiHideProperty()
  @AtLeastOneOf('fullName', 'phone', 'dateOfBirth')
  readonly body?: undefined;
}

@ApiSchema({ name: 'RequestEmailChangeRequest' })
export class RequestEmailChangeDto {
  @EmailField()
  newEmail!: string;
}

@ApiSchema({ name: 'ConfirmEmailChangeRequest' })
export class ConfirmEmailChangeDto {
  @OtpCodeField()
  code!: string;
}

@ApiSchema({ name: 'Me' })
export class MeDto {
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

  @ApiProperty({ type: Boolean })
  emailVerified!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  static from(user: User): MeDto {
    return Object.assign(new MeDto(), {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      dateOfBirth: user.dateOfBirth,
      role: user.role,
      cinemaId: user.cinemaId,
      emailVerified: user.emailVerifiedAt !== null,
      createdAt: user.createdAt.toISOString(),
    });
  }
}
