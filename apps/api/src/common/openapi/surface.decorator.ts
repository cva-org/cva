import { ApiExtension } from '@nestjs/swagger';

export const SURFACES = ['user', 'admin', 'staff'] as const;
export type Surface = (typeof SURFACES)[number];
export const SURFACE_EXTENSION = 'x-surfaces';

/** The webs whose client gets this route. A mark on a method replaces the one on its controller. */
export const ApiSurface = (...surfaces: [Surface, ...Surface[]]) =>
  ApiExtension(SURFACE_EXTENSION, surfaces);
