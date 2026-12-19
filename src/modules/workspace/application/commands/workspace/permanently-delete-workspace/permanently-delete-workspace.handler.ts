import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import type {
  WorkspacePurgeBlocker,
  WorkspacePurger,
} from 'src/modules/workspace/application/ports/workspace-purger.port';
import { workspaceChanged } from 'src/modules/workspace/application/realtime/workspace-realtime.events';
import { WORKSPACE_TYPES } from 'src/modules/workspace/workspace.types';
import type { ObjectStoragePort } from 'src/shared/application/ports/object-storage.port';
import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  userRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';
import { STORAGE_TYPES } from 'src/shared/infrastructure/storage/storage.types';
import { PermanentlyDeleteWorkspaceCommand } from './permanently-delete-workspace.command';

const BLOCKER_ERRORS: Record<
  WorkspacePurgeBlocker,
  { code: ErrorCode; message: string }
> = {
  PAID_PLAN_ACTIVE: {
    code: ErrorCode.WORKSPACE_PURGE_PAID_PLAN_ACTIVE,
    message: 'The paid plan of this workspace is still active',
  },
  MARKETPLACE_TEMPLATE: {
    code: ErrorCode.WORKSPACE_PURGE_MARKETPLACE_TEMPLATE,
    message: 'This workspace has templates released on the marketplace',
  },
};

@Injectable()
export class PermanentlyDeleteWorkspaceHandler {
  private readonly logger = new Logger(PermanentlyDeleteWorkspaceHandler.name);

  constructor(
    @Inject(WORKSPACE_TYPES.ports.WorkspacePurger)
    private readonly purger: WorkspacePurger,
    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
    @Inject(STORAGE_TYPES.ObjectStorage)
    private readonly storage: ObjectStoragePort,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(command: PermanentlyDeleteWorkspaceCommand): Promise<void> {
    const purged = await this.uow.runInTransaction(async (context) => {
      const workspace = await this.purger.lockWorkspace(
        command.workspaceId,
        context,
      );

      if (!workspace) {
        throw new NotFoundException('Workspace not found');
      }

      if (!workspace.isDeleted) {
        throw new ConflictException(
          'Only a workspace in the trash can be deleted permanently',
        );
      }

      const blocker = await this.purger.findBlocker(
        command.workspaceId,
        context,
      );

      if (blocker) {
        throw new ConflictException(BLOCKER_ERRORS[blocker]);
      }

      const result = await this.purger.purge(command.workspaceId, context);

      for (const memberId of result.memberIds) {
        this.realtime.publish(
          userRoom(memberId),
          workspaceChanged(command.workspaceId),
        );
      }

      return result;
    });

    for (const key of purged.storageKeys) {
      try {
        await this.storage.delete(key);
      } catch (error) {
        this.logger.warn(
          `Failed to delete stored file ${key} of workspace ${command.workspaceId}: ${String(error)}`,
        );
      }
    }
  }
}
