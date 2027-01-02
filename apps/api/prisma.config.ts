import { fileURLToPath } from 'node:url';
import { defineConfig as orm, postgres17, postgresDriver } from '@prisma/orm-postgres/config';
import { definePrismaConfig } from 'prisma/config';

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Emits this service's typed contract. Migrations live in packages/database. */
export default definePrismaConfig({
  parent: false,
  orm: orm({
    contract: {
      path: root('./prisma/contract.prisma'),
      requiredCapabilities: [...postgres17, ...postgresDriver],
    },
    output: root('./prisma'),
  }),
});
