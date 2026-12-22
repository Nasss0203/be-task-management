import { randomBytes } from 'node:crypto';
import { execFile, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { DataSource } from 'typeorm';

import { baselineDirectory, postgresTool } from './baseline';
import { migrationFiles } from './database-options';
import { DATABASE_ENTITIES } from './entities';

const execute = promisify(execFile);

async function findUnusedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

export class EphemeralPostgres {
  private constructor(
    private readonly root: string,
    private readonly binaries: string,
    private readonly port: number,
    private readonly password: string,
  ) {}

  static async start(): Promise<EphemeralPostgres> {
    const root = mkdtempSync(join(tmpdir(), 'taskmanly-spec-pg-'));
    const password = randomBytes(16).toString('hex');
    const passwordFile = join(root, 'password');
    writeFileSync(passwordFile, password, { flag: 'wx', mode: 0o600 });

    const cluster = new EphemeralPostgres(
      root,
      dirname(postgresTool('psql')),
      await findUnusedPort(),
      password,
    );

    try {
      await execute(cluster.binary('initdb'), [
        '-D',
        cluster.dataDirectory,
        '-U',
        'test_runner',
        `--pwfile=${passwordFile}`,
        '--auth=scram-sha-256',
        '--encoding=UTF8',
        '--locale=C',
        '--no-sync',
      ]);
      cluster.control([
        '-l',
        join(root, 'server.log'),
        '-o',
        `-h 127.0.0.1 -p ${cluster.port} -c fsync=off`,
        'start',
      ]);
      await execute(
        cluster.binary('psql'),
        [
          '-X',
          '-q',
          '-v',
          'ON_ERROR_STOP=1',
          '-f',
          join(baselineDirectory(), 'schema.sql'),
        ],
        {
          env: {
            ...process.env,
            PGHOST: '127.0.0.1',
            PGPORT: String(cluster.port),
            PGUSER: 'test_runner',
            PGPASSWORD: password,
            PGDATABASE: 'postgres',
          },
        },
      );
    } catch (error) {
      cluster.stop();
      throw error;
    }

    return cluster;
  }

  async connect({
    poolSize,
    migrationsBefore,
  }: {
    poolSize?: number;
    migrationsBefore?: string;
  } = {}): Promise<DataSource> {
    const source = new DataSource({
      type: 'postgres',
      host: '127.0.0.1',
      port: this.port,
      username: 'test_runner',
      password: this.password,
      database: 'postgres',
      schema: 'public',
      entities: DATABASE_ENTITIES,
      migrations: migrationFiles().filter(
        (file) => !migrationsBefore || basename(file) < migrationsBefore,
      ),
      poolSize,
      connectTimeoutMS: 2000,
    });
    await source.initialize();
    try {
      await source.runMigrations({ transaction: 'each' });
    } catch (error) {
      await source.destroy();
      throw error;
    }
    return source;
  }

  stop(): void {
    if (existsSync(join(this.dataDirectory, 'postmaster.pid'))) {
      this.control(['-m', 'fast', 'stop']);
    }
    rmSync(this.root, { recursive: true, force: true });
  }

  private get dataDirectory(): string {
    return join(this.root, 'data');
  }

  private binary(name: string): string {
    return join(
      this.binaries,
      `${name}${process.platform === 'win32' ? '.exe' : ''}`,
    );
  }

  private control(args: string[]): void {
    const { status } = spawnSync(
      this.binary('pg_ctl'),
      ['-D', this.dataDirectory, '-w', '-t', '20', ...args],
      { stdio: 'ignore', timeout: 25000, windowsHide: true },
    );
    if (status !== 0) {
      throw new Error(`pg_ctl ${args.at(-1)} failed`);
    }
  }
}

export async function createUser(
  db: DataSource,
  name: string,
): Promise<string> {
  const [{ id }] = await db.query<[{ id: string }]>(
    `INSERT INTO users (email, username) VALUES ($1, $2) RETURNING id`,
    [`${name}@example.test`, name],
  );
  return id;
}

export async function createWorkspace(
  db: DataSource,
  ownerId: string,
  slug: string,
): Promise<string> {
  const [{ id }] = await db.query<[{ id: string }]>(
    `INSERT INTO workspaces (name, slug, created_by) VALUES ($1, $1, $2) RETURNING id`,
    [slug, ownerId],
  );
  await addWorkspaceMember(db, id, ownerId, 'OWNER');
  return id;
}

export async function addWorkspaceMember(
  db: DataSource,
  workspaceId: string,
  userId: string,
  role: 'OWNER' | 'MEMBER',
): Promise<string> {
  const [{ id }] = await db.query<[{ id: string }]>(
    `INSERT INTO workspace_members (workspace_id, user_id, role_name) VALUES ($1, $2, $3) RETURNING id`,
    [workspaceId, userId, role],
  );
  return id;
}

export async function createPage(
  db: DataSource,
  workspaceId: string,
  ownerId: string,
  slug: string,
): Promise<string> {
  const [{ id }] = await db.query<[{ id: string }]>(
    `INSERT INTO pages (workspace_id, title, slug, created_by, public_subdomain)
     VALUES ($1, $2, $2, $3, $2) RETURNING id`,
    [workspaceId, slug, ownerId],
  );
  return id;
}
