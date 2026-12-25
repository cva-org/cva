import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { Client } from 'pg';

const run = promisify(execFile);

/** Any fixed number: test processes that build the template wait for each other on it. */
const TEMPLATE_LOCK = 742_001;

function databasePackage(): string {
  let directory = process.cwd();
  while (!existsSync(join(directory, 'pnpm-workspace.yaml'))) {
    const parent = dirname(directory);
    if (parent === directory) throw new Error('Run the tests inside the repository');
    directory = parent;
  }
  return join(directory, 'packages/database');
}

/** Changes with the migrations, so an old template is never reused. */
function migrationsHash(directory: string): string {
  const hash = createHash('sha256');
  for (const file of globSync('migrations/app/*/ops.json', { cwd: directory }).sort())
    hash.update(readFileSync(join(directory, file)));
  return hash.digest('hex').slice(0, 12);
}

export function urlOf(server: string, database: string): string {
  const url = new URL(server);
  url.pathname = `/${database}`;
  return url.href;
}

export async function withAdmin<T>(
  server: string,
  work: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString: urlOf(server, 'postgres') });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Creates and migrates the template once per migration set. Returns its name. */
export async function migratedTemplate(server: string): Promise<string> {
  const directory = databasePackage();
  const name = `cinema_test_template_${migrationsHash(directory)}`;
  await withAdmin(server, async (client) => {
    await client.query('SELECT pg_advisory_lock($1)', [TEMPLATE_LOCK]);
    const { rows } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (rows.length) return;
    // Built under another name first, so a failed migration never leaves a broken template.
    const draft = `${name}_draft`;
    await client.query(`DROP DATABASE IF EXISTS ${draft} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${draft}`);
    const url = urlOf(server, draft);
    await run(
      join(directory, 'node_modules/.bin/prisma'),
      ['db', 'migrate', '--no-advance-ref', '--db', url],
      { cwd: directory, env: { ...process.env, DATABASE_URL: url, DO_NOT_TRACK: '1' } },
    );
    await client.query(`ALTER DATABASE ${draft} RENAME TO ${name}`);
  });
  return name;
}
