import { fileURLToPath } from 'node:url';
import { definePrismaConfig } from 'prisma/config';
import { defineConfig as orm, postgres17, postgresDriver } from '@prisma/orm-postgres/config';

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Local runs read .env. Variables already set win, so CI and containers need no file.
try {
  process.loadEnvFile(root('./.env'));
} catch {
  // No .env file.
}

/** Every service contract together: one database, one migration history. */
export default definePrismaConfig({
  parent: false,
  orm: orm({
    contract: {
      path: root('../../apps/*/prisma/contract.prisma'),
      requiredCapabilities: [...postgres17, ...postgresDriver],
    },
    output: root('.'),
    db: { connection: process.env.DATABASE_URL },
    migrations: { dir: root('./migrations') },
  }),
});
