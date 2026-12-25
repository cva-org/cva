import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { SignInResult } from '../auth.service.js';
import { EmailField, PasswordField } from './fields.js';

const BEARER_TOKEN_TYPE = 'Bearer';

@ApiSchema({ name: 'LoginBody' })
export class LoginBodyDto {
  @EmailField()
  email!: string;

  @PasswordField()
  password!: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  remember: boolean = false;
}

@ApiSchema({ name: 'GoogleSignInBody' })
export class GoogleSignInBodyDto {
  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: 4096,
    description: 'ID token (`credential`) from the Google Identity Services button.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  credential!: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  remember: boolean = false;
}

@ApiSchema({ name: 'AccessToken' })
export class AccessTokenDto {
  @ApiProperty({ type: String })
  accessToken!: string;

  @ApiProperty({ type: String, enum: [BEARER_TOKEN_TYPE] })
  tokenType!: typeof BEARER_TOKEN_TYPE;

  /** Seconds. */
  @ApiProperty({ type: 'integer' })
  expiresIn!: number;

  static from({ accessToken, expiresIn }: SignInResult): AccessTokenDto {
    return Object.assign(new AccessTokenDto(), {
      accessToken,
      tokenType: BEARER_TOKEN_TYPE,
      expiresIn,
    });
  }
}
