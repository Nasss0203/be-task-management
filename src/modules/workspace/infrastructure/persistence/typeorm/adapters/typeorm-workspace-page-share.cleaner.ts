import { Injectable } from '@nestjs/common';
import type { WorkspacePageShareCleaner } from 'src/modules/workspace/application/ports/workspace-page-share-cleaner.port';
import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import { EntityManager } from 'typeorm';

@Injectable()
export class TypeOrmWorkspacePageShareCleaner implements WorkspacePageShareCleaner {
  async removeSharesOf(
    workspaceId: string,
    userId: string,
    context: PersistenceContext,
  ): Promise<string[]> {
    const manager = context as EntityManager;
    const [rows] = await manager.query<[{ page_id: string }[], number]>(
      `
      DELETE FROM page_shares share
      USING pages page
      WHERE page.id = share.page_id
        AND page.workspace_id = $1
        AND share.user_id = $2
      RETURNING share.page_id
      `,
      [workspaceId, userId],
    );

    return [...new Set(rows.map((row) => row.page_id))];
  }
}
