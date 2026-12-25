import { ApiProperty } from '@nestjs/swagger';
import { SendEmailDto } from '@repo/backend';

export class SendEmailResponseDto {
  @ApiProperty({ type: Boolean, enum: [true] })
  success!: true;

  @ApiProperty({ type: SendEmailDto })
  data!: SendEmailDto;

  @ApiProperty({ type: String })
  message!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  timestamp!: string;
}
