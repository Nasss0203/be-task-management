import type { EntityManager } from 'typeorm';

export async function lockPageBlockOrder(
  manager: EntityManager,
  pageId: string,
): Promise<void> {
  await manager.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('page-block-order:' || $1::text, 0))",
    [pageId],
  );
}
