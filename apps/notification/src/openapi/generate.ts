import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { writeFileSync } from 'node:fs';
import { AppModule } from '../app.module.js';
import { API_PREFIX } from '../config/constants.js';

// Preview mode builds no provider, so this needs no env, database or SMTP server.
const app = await NestFactory.create(AppModule, { preview: true, logger: ['error'] });
app.setGlobalPrefix(API_PREFIX, { exclude: ['health'] });

const config = new DocumentBuilder()
  .setOpenAPIVersion('3.1.0')
  .setTitle('Cinema notification')
  .setVersion('0.1.0')
  .addServer('/api/v1')
  .addBearerAuth(
    {
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Ed25519 JWT issued by api for notification',
    },
    'serviceToken',
  )
  .build();
// The builder has no field for the 3.1 `identifier`.
const license = { name: 'UNLICENSED', identifier: 'UNLICENSED' };
config.info.license = license;

const document = SwaggerModule.createDocument(app, config, {
  ignoreGlobalPrefix: true,
  autoTagControllers: false,
});
writeFileSync(
  new URL('../../openapi.json', import.meta.url),
  JSON.stringify(document, null, 2) + '\n',
);
