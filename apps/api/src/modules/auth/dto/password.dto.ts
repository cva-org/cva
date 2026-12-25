import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import {
  PASSWORD_ACTIONS,
  type PasswordAction,
  type PasswordOptionsResult,
} from '../password.service.js';
import { EmailField, NewPasswordField, OtpCodeField, PasswordField } from './fields.js';

@ApiSchema({ name: 'ChangePasswordBody' })
export class ChangePasswordBodyDto {
  @PasswordField()
  currentPassword!: string;

  @NewPasswordField()
  newPassword!: string;
}

@ApiSchema({ name: 'ForgotPasswordBody' })
export class ForgotPasswordBodyDto {
  @EmailField()
  email!: string;
}

@ApiSchema({ name: 'ResetPasswordBody' })
export class ResetPasswordBodyDto {
  @EmailField()
  email!: string;

  @OtpCodeField()
  code!: string;

  @NewPasswordField()
  newPassword!: string;
}

@ApiSchema({ name: 'PasswordOptions' })
export class PasswordOptionsDto {
  @ApiProperty({ type: String, enum: PASSWORD_ACTIONS })
  action!: PasswordAction;

  static from({ action }: PasswordOptionsResult): PasswordOptionsDto {
    return Object.assign(new PasswordOptionsDto(), { action });
  }
}
