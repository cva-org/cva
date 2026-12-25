import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { RegisterResult } from '../registration.service.js';
import { EmailField, NewPasswordField, OtpCodeField } from './fields.js';

const FULL_NAME_MAX_LENGTH = 100;

@ApiSchema({ name: 'RegisterBody' })
export class RegisterBodyDto {
  @EmailField()
  email!: string;

  @NewPasswordField('Password')
  password!: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: FULL_NAME_MAX_LENGTH })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(FULL_NAME_MAX_LENGTH)
  fullName!: string;
}

@ApiSchema({ name: 'VerifyEmailBody' })
export class VerifyEmailBodyDto {
  @EmailField()
  email!: string;

  @OtpCodeField()
  code!: string;
}

@ApiSchema({ name: 'ResendVerificationBody' })
export class ResendVerificationBodyDto {
  @EmailField()
  email!: string;
}

@ApiSchema({ name: 'RegisteredEmail' })
export class RegisteredEmailDto {
  @ApiProperty({ type: String, format: 'email' })
  email!: string;

  static from({ email }: RegisterResult): RegisteredEmailDto {
    return Object.assign(new RegisteredEmailDto(), { email });
  }
}
