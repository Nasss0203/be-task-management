import { DATABASE_ENTITIES } from 'src/database/entities';
import { getMetadataArgsStorage } from 'typeorm';

import {
  ADMIN_KINDS_BY_TABLE,
  ADMIN_TABLES_BY_KIND,
} from './admin-change-table-kinds';

const entityTables = new Set(
  getMetadataArgsStorage()
    .tables.filter((table) =>
      (DATABASE_ENTITIES as unknown[]).includes(table.target),
    )
    .map((table) => table.name),
);

describe('admin change table kinds', () => {
  it.each([...ADMIN_KINDS_BY_TABLE.keys()])(
    '%s is a table of a registered entity',
    (table) => {
      expect(entityTables.has(table)).toBe(true);
    },
  );

  it.each([
    'page_blocks',
    'page_visits',
    'template_analytics_events',
    'page_embeddings',
    'page_index_state',
    'outbox_deliveries',
    'database_rows',
    'database_row_values',
    'comments',
    'mentions',
    'attachments',
    'calendar_feeds',
    'google_calendar_syncs',
    'page_favorites',
    'page_shares',
    'page_access_requests',
    'page_edit_requests',
    'ai_generations',
    'ai_usage',
    'ai_ask_events',
  ])('does not map the high-volume or paused table %s', (table) => {
    expect(entityTables.has(table)).toBe(true);
    expect(ADMIN_KINDS_BY_TABLE.has(table)).toBe(false);
  });

  it('maps activities only to its own kind, not to security', () => {
    expect(ADMIN_KINDS_BY_TABLE.get('activities')).toEqual(['activities']);
  });

  it('indexes every table listed per kind', () => {
    for (const [kind, tables] of Object.entries(ADMIN_TABLES_BY_KIND)) {
      for (const table of tables) {
        expect(ADMIN_KINDS_BY_TABLE.get(table)).toContain(kind);
      }
    }
  });
});
