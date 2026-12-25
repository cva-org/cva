import { Controller, Get } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '#/common/auth/index.js';
import { RawResponse } from '#/common/responses/index.js';
import { SERVICE_NAME } from '#/config/index.js';

@Controller('health')
@ApiExcludeController()
export class HealthController {
  @Get()
  @Public()
  @RawResponse()
  check() {
    return { status: 'ok', service: SERVICE_NAME };
  }
}
