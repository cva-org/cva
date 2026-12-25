import { RequestMethod, type Type } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCESS_POLICY, type AccessPolicy } from '#/common/auth/access.decorators.js';
import { AdminCinemasController } from '#/modules/cinemas/admin-cinemas.controller.js';
import { CatalogCinemasController } from '#/modules/cinemas/catalog-cinemas.controller.js';
import { AdminLayoutsController } from '#/modules/cinemas/layouts/admin-layouts.controller.js';
import { AdminRoomsController } from '#/modules/cinemas/rooms/admin-rooms.controller.js';
import { AdminSeatTypesController } from '#/modules/cinemas/seat-types/admin-seat-types.controller.js';
import { AdminSeatsController } from '#/modules/cinemas/seats/admin-seats.controller.js';

type Operation = { operationId: string; tags: string[]; responses: Record<string, unknown> };
const baseline = JSON.parse(
  readFileSync(new URL('../../../../../openapi/baseline.json', import.meta.url), 'utf8'),
) as { paths: Record<string, Record<string, Operation>> };

const operations = new Map(
  Object.entries(baseline.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => [
      operation.operationId,
      { route: `${method} ${path.replace(/^\/api\/v1/, '')}`, tags: operation.tags },
    ]),
  ),
);

function routesOf(controller: Type<unknown>) {
  const prototype = controller.prototype as Record<string, object>;
  const base = Reflect.getMetadata('path', controller) as string;
  const classTags = Reflect.getMetadata('swagger/apiUseTags', controller) as string[] | undefined;
  return Object.getOwnPropertyNames(prototype)
    .filter((name) => Reflect.hasMetadata('method', prototype[name]!))
    .map((name) => {
      const handler = prototype[name]!;
      const path = (Reflect.getMetadata('path', handler) as string).replace(/^\//, '');
      const method = RequestMethod[Reflect.getMetadata('method', handler) as number]!;
      const policy = Reflect.getMetadata(ACCESS_POLICY, handler) as AccessPolicy;
      const { operationId } = Reflect.getMetadata('swagger/apiOperation', handler) as Operation;
      const fullPath = `/${base}${path && `/${path}`}`.replace(/:(\w+)/g, '{$1}');
      return {
        operationId,
        route: `${method.toLowerCase()} ${fullPath}`,
        tags: (Reflect.getMetadata('swagger/apiUseTags', handler) as string[]) ?? classTags,
        access: policy.permission ?? policy.mode,
      };
    });
}

const routes = [
  AdminCinemasController,
  AdminRoomsController,
  AdminLayoutsController,
  AdminSeatsController,
  AdminSeatTypesController,
  CatalogCinemasController,
].flatMap(routesOf);

describe('cinema routes', () => {
  it.each(routes)('$operationId keeps its path and tag', ({ operationId, route, tags }) => {
    expect({ route, tags }).toEqual(operations.get(operationId));
  });

  it('keeps the permission of every route', () => {
    expect(Object.fromEntries(routes.map((route) => [route.operationId, route.access]))).toEqual({
      listCinemas: 'cinemas:read',
      createCinema: 'cinemas:manage',
      getCinema: 'cinemas:read',
      updateCinema: 'cinemas:manage',
      deleteCinema: 'cinemas:manage',
      listRooms: 'rooms:read',
      createRoom: 'rooms:manage',
      getRoom: 'rooms:read',
      updateRoom: 'rooms:manage',
      deleteRoom: 'rooms:manage',
      listRoomLayouts: 'layouts:read',
      getLayoutDraft: 'layouts:manage',
      saveLayoutDraft: 'layouts:manage',
      deleteLayoutDraft: 'layouts:manage',
      copyLayoutDraft: 'layouts:manage',
      publishLayoutDraft: 'layouts:manage',
      getRoomLayout: 'layouts:read',
      updateSeatStatus: 'seats:manage',
      listSeatTypes: 'seat-types:read',
      createSeatType: 'seat-types:manage',
      updateSeatType: 'seat-types:manage',
      deleteSeatType: 'seat-types:manage',
      listCatalogCinemas: 'public',
      getCatalogCinema: 'public',
      listCatalogCinemaConcessions: 'public',
    });
  });
});
