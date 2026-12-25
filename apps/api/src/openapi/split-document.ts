import type { OpenAPIObject } from '@nestjs/swagger';
import { type Surface, SURFACE_EXTENSION, SURFACES } from '#/common/openapi/surface.decorator.js';
import { HTTP_METHODS } from './document.js';

type Operation = NonNullable<OpenAPIObject['paths'][string]['get']>;

const SCHEMA_REF = '#/components/schemas/';

/** The document of one web: its operations and only the schemas they reach. */
export function splitBySurface(document: OpenAPIObject, surface: Surface): OpenAPIObject {
  return keepOperations(document, (operation, name) =>
    surfacesOf(operation, name).includes(surface),
  );
}

/** The full document without the internal marks. */
export function withoutSurfaces(document: OpenAPIObject): OpenAPIObject {
  return keepOperations(document, (operation, name) => surfacesOf(operation, name).length > 0);
}

function keepOperations(
  document: OpenAPIObject,
  keep: (operation: Operation, name: string) => boolean,
): OpenAPIObject {
  const copy = structuredClone(document);
  for (const [path, item] of Object.entries(copy.paths)) {
    for (const method of HTTP_METHODS) {
      const operation = item[method];
      if (!operation) continue;
      if (keep(operation, `${method.toUpperCase()} ${path}`)) {
        delete (operation as unknown as Record<string, unknown>)[SURFACE_EXTENSION];
      } else delete item[method];
    }
    if (!HTTP_METHODS.some((method) => item[method])) delete copy.paths[path];
  }

  const schemas = copy.components?.schemas ?? {};
  const used = reachableSchemas(copy.paths, schemas);
  copy.components = {
    ...copy.components,
    schemas: Object.fromEntries(Object.entries(schemas).filter(([name]) => used.has(name))),
  };
  return copy;
}

function surfacesOf(operation: Operation, name: string): Surface[] {
  const marks = (operation as unknown as Record<string, unknown>)[SURFACE_EXTENSION];
  const surfaces = Array.isArray(marks) ? SURFACES.filter((value) => marks.includes(value)) : [];
  if (surfaces.length === 0) throw new Error(`${name} has no @ApiSurface()`);
  return surfaces;
}

function reachableSchemas(root: unknown, schemas: Record<string, unknown>): Set<string> {
  const used = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref' && typeof child === 'string' && child.startsWith(SCHEMA_REF)) {
        const name = child.slice(SCHEMA_REF.length);
        if (used.has(name)) continue;
        if (!schemas[name]) throw new Error(`Schema ${name} is missing`);
        used.add(name);
        visit(schemas[name]);
      } else visit(child);
    }
  };
  visit(root);
  return used;
}
