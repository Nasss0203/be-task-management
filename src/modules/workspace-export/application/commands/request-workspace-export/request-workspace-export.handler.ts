import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

import { WORKSPACE_EXPORT_TYPES } from '../../../workspace-export.types';
import { WorkspaceExportDto } from '../../dto/workspace-export.dto';
import type { WorkspaceExportJobQueue } from '../../ports/workspace-export-files.port';
import type { WorkspaceExportRepository } from '../../ports/workspace-export.repository.port';
import type { RequestWorkspaceExportCommand } from './request-workspace-export.command';

@Injectable()
export class RequestWorkspaceExportHandler {
  constructor(
    @Inject(WORKSPACE_EXPORT_TYPES.repositories.WorkspaceExportRepository)
    private readonly exports: WorkspaceExportRepository,

    @Inject(WORKSPACE_EXPORT_TYPES.ports.WorkspaceExportJobQueue)
    private readonly queue: WorkspaceExportJobQueue,
  ) {}

  async execute({
    workspaceId,
    actorId,
  }: RequestWorkspaceExportCommand): Promise<WorkspaceExportDto> {
    const created = await this.exports.createQueued(workspaceId, actorId);

    if (!created) {
      throw new ConflictException('An export is already in progress');
    }

    try {
      await this.queue.enqueue(created.id);
    } catch {
      await this.exports.markFailed(created.id, 'Could not start the export.');
      throw new ServiceUnavailableException('Could not start the export');
    }

    return WorkspaceExportDto.fromDomain(created);
  }
}
