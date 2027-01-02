import { execFile } from 'node:child_process';
import { globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../..', import.meta.url));

/** Where each `prisma.config.ts` writes its contract, from the repository root. */
const contracts = [
  'packages/database',
  ...globSync('apps/*/prisma/contract.prisma', { cwd: root }).map(dirname),
].map((folder) => folder.replaceAll('\\', '/'));

it.concurrent.each(contracts)(
  '%s holds the contract of its schema, otherwise run `pnpm contract:emit`',
  async (folder) => {
    const project = join(root, folder.replace(/\/prisma$/, ''));
    const output = mkdtempSync(join(tmpdir(), 'cva-contract-'));
    try {
      const cli = join(project, 'node_modules/prisma/dist/prisma.js');
      await run(process.execPath, [cli, 'contract', 'emit', '--output-path', output], {
        cwd: project,
        env: { ...process.env, DO_NOT_TRACK: '1' },
      });
      for (const file of ['contract.json', 'contract.d.ts']) {
        const committed = readFileSync(join(root, folder, file), 'utf8');
        expect(committed, file).toBe(readFileSync(join(output, file), 'utf8'));
      }
    } finally {
      rmSync(output, { recursive: true });
    }
  },
  60_000,
);
