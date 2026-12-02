import 'dotenv/config';
import {
  activeMigrationNames,
  baselineLineage,
  loadBaseline,
} from '../src/database/baseline';
import source from '../src/database/data-source';
import {
  inspectHistory,
  migrationHistory,
  readOnlyDataSource,
} from '../src/database/migration-safety';

async function countPendingMigrations(): Promise<number> {
  const db = readOnlyDataSource(source.options);
  try {
    await db.initialize();
    const rows = await migrationHistory(db);
    const lineage = baselineLineage(rows, loadBaseline());
    if (!lineage.valid)
      throw new Error('Migration history differs from the baseline');
    const history = inspectHistory(
      activeMigrationNames(db),
      rows,
      lineage.legacy,
    );
    if (history.errors.length) throw new Error(history.errors.join('\n'));
    return history.pending.length;
  } finally {
    if (db.isInitialized) await db.destroy();
  }
}

countPendingMigrations()
  .then((count) => console.log(`PENDING_MIGRATIONS=${count}`))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Check failed');
    process.exitCode = 1;
  });
