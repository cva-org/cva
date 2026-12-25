import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ErrorDetailDto {
  @ApiPropertyOptional()
  field?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  resourceId?: string;

  @ApiProperty()
  message!: string;

  @ApiPropertyOptional()
  code?: string;
}

export class ErrorResponseDto {
  @ApiProperty({ enum: [false] })
  success!: false;

  @ApiProperty()
  message!: string;

  @ApiProperty()
  code!: string;

  @ApiPropertyOptional({ type: [ErrorDetailDto] })
  errors?: ErrorDetailDto[];

  @ApiProperty({ format: 'date-time' })
  timestamp!: string;

  @ApiPropertyOptional()
  requestId?: string;
}
