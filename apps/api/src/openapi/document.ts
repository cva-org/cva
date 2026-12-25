import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { publicSchemaName } from '#/common/openapi/schema-name.js';
import { SECURITY_SCHEME } from '#/common/openapi/security.js';
import { API_PREFIX } from '#/config/constants.js';

const REFRESH_COOKIE = 'refresh_token_user';

/** The full document of the API, with the web surfaces still marked on each operation. */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion('3.1.0')
    .setTitle('Cinema API')
    .setVersion('0.1.0')
    .setDescription('Core service: accounts, movies, cinemas, showtimes and prices.')
    .setLicense('UNLICENSED', '')
    .addServer(API_PREFIX)
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, SECURITY_SCHEME.BEARER)
    .addCookieAuth(
      REFRESH_COOKIE,
      { type: 'apiKey', in: 'cookie', name: REFRESH_COOKIE },
      SECURITY_SCHEME.REFRESH_COOKIE,
    )
    .build();
  config.info.license = { name: 'UNLICENSED', identifier: 'UNLICENSED' } as never;

  const document = SwaggerModule.createDocument(app, config, {
    ignoreGlobalPrefix: true,
    autoTagControllers: false,
  });
  return publicNames(markPublicRoutes(document));
}

export const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

/** An empty list says "no credentials"; leaving it out says nothing. */
function markPublicRoutes(document: OpenAPIObject): OpenAPIObject {
  for (const path of Object.values(document.paths)) {
    for (const method of HTTP_METHODS) {
      const operation = path[method];
      if (operation) operation.security ??= [];
    }
  }
  return document;
}

const SCHEMA_REF = '#/components/schemas/';

/** Publishes DTO classes without their `Dto` suffix. */
function publicNames(document: OpenAPIObject): OpenAPIObject {
  const schemas = document.components?.schemas ?? {};
  const names = Object.keys(schemas).map(publicSchemaName);
  const duplicate = names.find((name, index) => names.indexOf(name) !== index);
  if (duplicate) throw new Error(`Two DTOs are published as ${duplicate}`);

  return JSON.parse(JSON.stringify(document), (key: string, value: unknown) => {
    if (key === '$ref' && typeof value === 'string' && value.startsWith(SCHEMA_REF)) {
      return SCHEMA_REF + publicSchemaName(value.slice(SCHEMA_REF.length));
    }
    if (key === 'schemas' && typeof value === 'object' && value !== null) {
      return Object.fromEntries(
        Object.entries(value)
          .map(([name, schema]) => [publicSchemaName(name), schema] as const)
          .sort(([a], [b]) => a.localeCompare(b)),
      );
    }
    return value;
  }) as OpenAPIObject;
}
