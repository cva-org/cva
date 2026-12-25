import type { OpenAPIObject } from '@nestjs/swagger';
import { describe, expect, it } from 'vitest';
import { splitBySurface, withoutSurfaces } from '#/openapi/split-document.js';

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const get = (operationId: string, schema: string, surfaces?: string[]) => ({
  get: {
    operationId,
    responses: { 200: { description: 'OK', content: { json: { schema: ref(schema) } } } },
    ...(surfaces && { 'x-surfaces': surfaces }),
  },
});
const document = (paths: object) =>
  ({
    openapi: '3.1.0',
    info: { title: 'Test', version: '1' },
    paths,
    components: {
      schemas: {
        Movie: { type: 'object', properties: { genre: ref('Genre') } },
        Genre: { type: 'string' },
        User: { type: 'object' },
      },
    },
  }) as unknown as OpenAPIObject;

describe('splitBySurface', () => {
  const full = document({
    '/movies': get('listMovies', 'Movie', ['user', 'admin']),
    '/users': get('listUsers', 'User', ['admin']),
  });

  it('keeps the operations of the web and the schemas they reach', () => {
    const user = splitBySurface(full, 'user');
    expect(Object.keys(user.paths)).toEqual(['/movies']);
    expect(Object.keys(user.components?.schemas ?? {})).toEqual(['Movie', 'Genre']);
    expect(JSON.stringify(user)).not.toContain('x-surfaces');
    expect(Object.keys(splitBySurface(full, 'admin').paths)).toHaveLength(2);
    expect(splitBySurface(full, 'staff').paths).toEqual({});
  });

  it('fails on a route without a mark', () => {
    const unmarked = document({ '/movies': get('listMovies', 'Movie') });
    expect(() => withoutSurfaces(unmarked)).toThrow('GET /movies has no @ApiSurface()');
  });
});
