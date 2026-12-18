import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';

export type WorkspacePurgeBlocker = 'PAID_PLAN_ACTIVE' | 'MARKETPLACE_TEMPLATE';

export type PurgedWorkspace = {
  memberIds: string[];
  storageKeys: string[];
};

export interface WorkspacePurger {
  lockWorkspace(
    workspaceId: string,
    context: PersistenceContext,
  ): Promise<{ isDeleted: boolean } | null>;

  findBlocker(
    workspaceId: string,
    context: PersistenceContext,
  ): Promise<WorkspacePurgeBlocker | null>;

  purge(
    workspaceId: string,
    context: PersistenceContext,
  ): Promise<PurgedWorkspace>;
}
