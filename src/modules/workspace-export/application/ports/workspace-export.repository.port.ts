import type {
  WorkspaceExport,
  WorkspaceExportResult,
} from '../../domain/workspace-export';

export interface WorkspaceExportRepository {
  createQueued(
    workspaceId: string,
    requestedBy: string,
  ): Promise<WorkspaceExport | null>;

  findById(id: string): Promise<WorkspaceExport | null>;

  listRecent(
    workspaceId: string,
    requestedBy: string,
    limit: number,
  ): Promise<WorkspaceExport[]>;

  markRunning(id: string): Promise<void>;

  markSucceeded(id: string, result: WorkspaceExportResult): Promise<void>;

  markFailed(id: string, errorMessage: string): Promise<void>;

  findExpired(now: Date, limit: number): Promise<WorkspaceExport[]>;

  markExpired(id: string): Promise<void>;

  failStale(startedBefore: Date, errorMessage: string): Promise<number>;
}
