import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsEmail,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const EMAIL_TEMPLATES = ['email-verification', 'password-reset', 'email-change'] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

/** Every account email carries a one-time code. */
export const OTP_EMAIL_TEMPLATES = EMAIL_TEMPLATES;
export type OtpEmailTemplate = EmailTemplate;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class OtpEmailData {
  @ApiProperty({ type: String, minLength: 1, maxLength: 100 })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  fullName!: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: 32 })
  @Transform(trim)
  @IsString()
  @Length(1, 32)
  code!: string;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 1440 })
  @IsInt()
  @Min(1)
  @Max(1440)
  expiresInMinutes!: number;
}

export type EmailTemplateData<_T extends EmailTemplate = EmailTemplate> = OtpEmailData;

/** Request body of `POST /api/v1/internal/emails` between `api` and `notification`. */
export class SendEmailBody {
  @ApiProperty({ enum: EMAIL_TEMPLATES })
  @IsIn(EMAIL_TEMPLATES)
  template!: EmailTemplate;

  @ApiProperty({ type: String, format: 'email', maxLength: 254 })
  @Transform(trimLower)
  @IsEmail()
  @MaxLength(254)
  to!: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: 255 })
  @Transform(trim)
  @IsString()
  @Length(1, 255)
  idempotencyKey!: string;

  @ApiProperty({ type: () => OtpEmailData })
  @IsDefined()
  @ValidateNested()
  @Type(() => OtpEmailData)
  data!: OtpEmailData;
}

/** Response `data` of `POST /api/v1/internal/emails` (202 Accepted). */
export class SendEmailDto {
  @ApiProperty({ type: String, format: 'uuid' })
  @IsUUID()
  id!: string;
}
