import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';

export interface WorkspacePageShareCleaner {
  removeSharesOf(
    workspaceId: string,
    userId: string,
    context: PersistenceContext,
  ): Promise<string[]>;
}
