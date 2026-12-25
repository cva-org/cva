import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { SendEmailBody, type SendEmailDto, ServiceScope, ServiceTokenGuard } from '@repo/backend';
import { SuccessResponse } from '@repo/contracts';
import { ApiErrors } from '#/openapi/api-errors.decorator.js';
import { SendEmailResponseDto } from './dto/send-email.dto.js';
import { EmailsService } from './emails.service.js';

@ApiBearerAuth('serviceToken')
@Controller('internal/emails')
@UseGuards(ServiceTokenGuard)
export class EmailsController {
  constructor(private readonly emails: EmailsService) {}

  @Post()
  @HttpCode(202)
  @ServiceScope('emails:send')
  @ApiOperation({
    operationId: 'sendEmail',
    summary: 'Accept a templated email for delivery',
    description: 'Requires aud=notification and scope=emails:send.',
  })
  @ApiHeader({ name: 'x-request-id', required: false, schema: { type: 'string' } })
  @ApiResponse({
    status: 202,
    description: 'Accepted',
    type: SendEmailResponseDto,
    headers: { 'x-request-id': { schema: { type: 'string' }, required: true } },
  })
  @ApiErrors(400, 401, 413, 429, 500, 503)
  async send(@Body() body: SendEmailBody): Promise<SuccessResponse<SendEmailDto>> {
    return SuccessResponse.of(await this.emails.send(body));
  }
}
