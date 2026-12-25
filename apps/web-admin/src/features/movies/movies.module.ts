import { FilmIcon } from 'lucide-react';
import type { AdminModule, AdminRoute } from '@/features/admin/admin-module';

export const moviesModule: AdminModule = {
  path: 'movies',
  label: 'Movies',
  description: 'Create, edit, publish and archive movies in the catalog.',
  icon: FilmIcon,
  permission: 'movies:read',
};

export const movieNewRoute: AdminRoute = {
  path: 'movies/new',
  label: 'New movie',
  permission: 'movies:manage',
};

export const movieDetailRoute: AdminRoute = {
  path: 'movies/:id',
  label: 'Movie details',
  permission: 'movies:read',
};

export const movieVersionsRoute: AdminRoute = {
  path: 'movies/:id/versions',
  label: 'Movie versions',
  permission: 'movie-versions:read',
};
