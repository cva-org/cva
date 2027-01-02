import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { Client } from 'pg';

const run = promisify(execFile);

/** Any fixed number: test processes that build the template wait for each other on it. */
const TEMPLATE_LOCK = 742_001;

function repositoryRoot(): string {
  let directory = process.cwd();
  while (!existsSync(join(directory, 'pnpm-workspace.yaml'))) {
    const parent = dirname(directory);
    if (parent === directory) throw new Error('Run the tests inside the repository');
    directory = parent;
  }
  return directory;
}

export function urlOf(server: string, database: string, role?: string): string {
  const url = new URL(server);
  url.pathname = `/${database}`;
  if (role) url.searchParams.set('options', `-c role=${role}`);
  return url.href;
}

export async function withAdmin<T>(url: string, work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Runs the Prisma CLI of packages/database. Its bin is a shell script, which Windows cannot run. */
export async function runPrisma(args: string[], url: string): Promise<string> {
  const cwd = join(repositoryRoot(), 'packages/database');
  const cli = join(cwd, 'node_modules/prisma');
  const { bin } = JSON.parse(readFileSync(join(cli, 'package.json'), 'utf8')) as {
    bin: { prisma: string };
  };
  const { stdout } = await run(process.execPath, [join(cli, bin.prisma), ...args, '--db', url], {
    cwd,
    env: { ...process.env, DATABASE_URL: url, DO_NOT_TRACK: '1' },
  });
  return stdout;
}

/**
 * Creates the template once per set of migrations and grants, the way docker/postgres does, and
 * returns its name.
 */
export async function migratedTemplate(server: string): Promise<string> {
  const root = repositoryRoot();
  const grants = readFileSync(join(root, 'docker/postgres/init.sql'), 'utf8');
  const hash = createHash('sha256').update(grants);
  const migrations = join(root, 'packages/database/migrations/app');
  for (const file of globSync('*/ops.json', { cwd: migrations }).sort())
    hash.update(readFileSync(join(migrations, file)));
  const name = `cva_test_template_${hash.digest('hex').slice(0, 12)}`;

  await withAdmin(server, async (client) => {
    await client.query('SELECT pg_advisory_lock($1)', [TEMPLATE_LOCK]);
    const { rows } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (rows.length) return;
    // Built under another name first, so a failed migration never leaves a broken template.
    const draft = `${name}_draft`;
    await client.query(`DROP DATABASE IF EXISTS ${draft} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${draft}`);
    await withAdmin(urlOf(server, draft), (admin) => admin.query(grants));
    await runPrisma(['db', 'migrate', '--no-advance-ref'], urlOf(server, draft, 'migration'));
    await client.query(`ALTER DATABASE ${draft} RENAME TO ${name}`);
  });
  return name;
}
