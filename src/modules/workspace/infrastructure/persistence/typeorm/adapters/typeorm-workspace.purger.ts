import { Injectable } from '@nestjs/common';
import type {
  PurgedWorkspace,
  WorkspacePurgeBlocker,
  WorkspacePurger,
} from 'src/modules/workspace/application/ports/workspace-purger.port';
import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import { EntityManager } from 'typeorm';

const PAGE_TABLES_WITHOUT_FOREIGN_KEY = [
  'page_shares',
  'page_share_links',
  'page_favorites',
  'page_access_requests',
  'page_edit_requests',
  'databases',
] as const;

const WORKSPACE_TABLES_WITHOUT_FOREIGN_KEY = [
  'notifications',
  'activities',
  'ai_ask_events',
  'billing_usage',
] as const;

@Injectable()
export class TypeOrmWorkspacePurger implements WorkspacePurger {
  async lockWorkspace(
    workspaceId: string,
    context: PersistenceContext,
  ): Promise<{ isDeleted: boolean } | null> {
    const manager = context as EntityManager;
    const rows = await manager.query<{ deleted_at: Date | null }[]>(
      'SELECT deleted_at FROM workspaces WHERE id = $1 FOR UPDATE',
      [workspaceId],
    );

    return rows.length ? { isDeleted: rows[0].deleted_at !== null } : null;
  }

  async findBlocker(
    workspaceId: string,
    context: PersistenceContext,
  ): Promise<WorkspacePurgeBlocker | null> {
    const manager = context as EntityManager;
    const paidPlans = await manager.query<unknown[]>(
      `
      SELECT 1 FROM workspace_subscriptions
      WHERE workspace_id = $1
        AND status IN ('ACTIVE', 'PAST_DUE')
        AND current_period_end > now()
      LIMIT 1
      `,
      [workspaceId],
    );
    if (paidPlans.length) return 'PAID_PLAN_ACTIVE';

    const marketplaceTemplates = await manager.query<unknown[]>(
      `
      SELECT 1 FROM page_templates template
      WHERE template.workspace_id = $1
        AND (
          EXISTS (SELECT 1 FROM template_purchases p WHERE p.template_id = template.id)
          OR EXISTS (SELECT 1 FROM template_marketplace_releases r WHERE r.template_id = template.id)
          OR EXISTS (SELECT 1 FROM template_reviews v WHERE v.template_id = template.id)
          OR EXISTS (SELECT 1 FROM template_analytics_events e WHERE e.template_id = template.id)
        )
      LIMIT 1
      `,
      [workspaceId],
    );

    return marketplaceTemplates.length ? 'MARKETPLACE_TEMPLATE' : null;
  }

  async purge(
    workspaceId: string,
    context: PersistenceContext,
  ): Promise<PurgedWorkspace> {
    const manager = context as EntityManager;

    const members = await manager.query<{ user_id: string }[]>(
      'SELECT user_id FROM workspace_members WHERE workspace_id = $1',
      [workspaceId],
    );

    for (const table of PAGE_TABLES_WITHOUT_FOREIGN_KEY) {
      await manager.query(
        `DELETE FROM ${table} WHERE page_id IN (SELECT id FROM pages WHERE workspace_id = $1)`,
        [workspaceId],
      );
    }

    for (const table of WORKSPACE_TABLES_WITHOUT_FOREIGN_KEY) {
      await manager.query(`DELETE FROM ${table} WHERE workspace_id = $1`, [
        workspaceId,
      ]);
    }

    const [attachments] = await manager.query<
      [{ storage_key: string | null }[], number]
    >(
      `DELETE FROM attachments WHERE workspace_id = $1
       RETURNING CASE WHEN provider = 'S3' THEN storage_key END AS storage_key`,
      [workspaceId],
    );
    const exports = await manager.query<{ file_key: string }[]>(
      'SELECT file_key FROM workspace_exports WHERE workspace_id = $1 AND file_key IS NOT NULL',
      [workspaceId],
    );

    await manager.query('DELETE FROM published_sites WHERE workspace_id = $1', [
      workspaceId,
    ]);
    await manager.query('DELETE FROM workspaces WHERE id = $1', [workspaceId]);

    return {
      memberIds: members.map((member) => member.user_id),
      storageKeys: [
        ...attachments.flatMap((row) => row.storage_key ?? []),
        ...exports.map((row) => row.file_key),
      ],
    };
  }
}
