import { connection } from 'next/server';
import type { RuntimeConfig } from './runtime-config.impl';

/**
 * Call it in the root layout (a server component). It reads the environment on every request,
 * so one image runs in every environment.
 */
export async function readRuntimeConfig(): Promise<RuntimeConfig> {
  await connection();
  return {
    apiBaseUrl: process.env.API_BASE_URL || '/api/v1',
    googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  };
}
