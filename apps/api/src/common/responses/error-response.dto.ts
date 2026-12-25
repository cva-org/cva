import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import { ERROR_CODE_HTTP_STATUS } from '#/common/errors/http-status.js';

@ApiSchema({ name: 'ErrorDetail' })
export class ErrorDetailDto {
  @ApiPropertyOptional({ type: String })
  field?: string;

  @ApiPropertyOptional({ type: String, format: 'uuid' })
  resourceId?: string;

  @ApiProperty({ type: String })
  message!: string;

  @ApiPropertyOptional({ type: String })
  code?: string;
}

@ApiSchema({ name: 'ErrorResponse' })
export class ErrorResponseDto {
  @ApiProperty({ type: Boolean, enum: [false] })
  success!: false;

  @ApiProperty({ type: String })
  message!: string;

  // Every code is published as ErrorCode for generated clients.
  @ApiProperty({ enum: Object.keys(ERROR_CODE_HTTP_STATUS), enumName: 'ErrorCode' })
  code!: string;

  @ApiPropertyOptional({ type: () => ErrorDetailDto, isArray: true })
  errors?: ErrorDetailDto[];

  @ApiProperty({ type: String, format: 'date-time' })
  timestamp!: string;

  @ApiPropertyOptional({ type: String })
  requestId?: string;
}
