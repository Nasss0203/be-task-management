import {
  assertFreshlyBootstrapped,
  initDatabase,
} from '../../scripts/init-database';

function databaseWith(options: {
  history?: object[];
  tables?: string[];
  filledTable?: string;
}) {
  return {
    query: jest.fn((sql: string): Promise<any> => {
      if (sql.includes('to_regclass'))
        return Promise.resolve([
          { relation: options.history ? 'migrations' : null },
        ]);
      if (sql.includes('FROM public.migrations ORDER BY id'))
        return Promise.resolve(options.history);
      if (sql.includes('pg_tables'))
        return Promise.resolve(
          (options.tables ?? []).map((name) => ({ name })),
        );
      return Promise.resolve([
        {
          hasRows:
            options.filledTable !== undefined &&
            sql.includes(`public.${options.filledTable})`),
        },
      ]);
    }),
  };
}

describe('assertFreshlyBootstrapped', () => {
  it('accepts a bootstrapped database without data or migration history', async () => {
    const db = databaseWith({ history: [], tables: ['migrations', 'users'] });

    await expect(assertFreshlyBootstrapped(db)).resolves.toBeUndefined();
  });

  it.each([
    [
      'migration history exists',
      { history: [{ id: 1 }], tables: ['users'] },
      'migration history already exists',
    ],
    ['the baseline is missing', {}, 'the baseline has not been applied'],
    [
      'a later table contains data',
      { tables: ['pages', 'users'], filledTable: 'users' },
      'table users already contains data',
    ],
  ])('refuses when %s', async (_, options, message) => {
    await expect(
      assertFreshlyBootstrapped(databaseWith(options)),
    ).rejects.toThrow(message);
  });
});

describe('initDatabase', () => {
  const originalEnvironment = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnvironment,
      SUPER_ADMIN_EMAIL: 'admin@example.test',
      SUPER_ADMIN_USERNAME: 'admin',
      SUPER_ADMIN_PASSWORD: 'x'.repeat(12),
    };
  });

  afterEach(() => {
    process.env = originalEnvironment;
  });

  it('allows destructive SQL only for the migrations after the fresh check', async () => {
    const steps: string[] = [];
    const run = jest.fn(
      (script: string, _args?: string[], allowDestructive?: boolean) => {
        steps.push(`${script}${allowDestructive ? ' (allowed)' : ''}`);
      },
    );

    await initDatabase(['--apply'], run, () => {
      steps.push('fresh check');
      return Promise.resolve();
    });

    expect(steps).toEqual([
      'scripts/baseline-tools.ts',
      'fresh check',
      'scripts/local-migration.ts (allowed)',
      'src/database/seeds/billing-catalog.seed.ts',
      'src/database/seeds/template-categories.seed.ts',
      'src/database/seeds/super-admin.seed.ts',
    ]);
  });

  it('only runs the bootstrap dry-run without --apply', async () => {
    const run = jest.fn();
    const verifyFresh = jest.fn();

    await initDatabase(['--expect-host=postgres'], run, verifyFresh);

    expect(run.mock.calls).toEqual([
      ['scripts/baseline-tools.ts', ['bootstrap', '--expect-host=postgres']],
    ]);
    expect(verifyFresh).not.toHaveBeenCalled();
  });

  it('does not migrate or seed when the fresh check fails', async () => {
    const run = jest.fn();

    await expect(
      initDatabase(['--apply'], run, () =>
        Promise.reject(new Error('Init refused')),
      ),
    ).rejects.toThrow('Init refused');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('does not check or migrate when bootstrap fails', async () => {
    const run = jest.fn(() => {
      throw new Error('bootstrap failed');
    });
    const verifyFresh = jest.fn();

    await expect(initDatabase(['--apply'], run, verifyFresh)).rejects.toThrow(
      'bootstrap failed',
    );
    expect(run).toHaveBeenCalledTimes(1);
    expect(verifyFresh).not.toHaveBeenCalled();
  });

  it('stops before bootstrap when the admin account settings are missing', async () => {
    delete process.env.SUPER_ADMIN_PASSWORD;
    const run = jest.fn();

    await expect(initDatabase(['--apply'], run, jest.fn())).rejects.toThrow(
      'SUPER_ADMIN_PASSWORD',
    );
    expect(run).not.toHaveBeenCalled();
  });
});
