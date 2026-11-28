import { Inject, Injectable } from '@nestjs/common';

import { WORKSPACE_EXPORT_LIMITS } from '../../../domain/workspace-export';
import { WORKSPACE_EXPORT_TYPES } from '../../../workspace-export.types';
import { WorkspaceExportDto } from '../../dto/workspace-export.dto';
import type { WorkspaceExportRepository } from '../../ports/workspace-export.repository.port';
import type { ListWorkspaceExportsQuery } from './list-workspace-exports.query';

@Injectable()
export class ListWorkspaceExportsHandler {
  constructor(
    @Inject(WORKSPACE_EXPORT_TYPES.repositories.WorkspaceExportRepository)
    private readonly exports: WorkspaceExportRepository,
  ) {}

  async execute({
    workspaceId,
    actorId,
  }: ListWorkspaceExportsQuery): Promise<WorkspaceExportDto[]> {
    const records = await this.exports.listRecent(
      workspaceId,
      actorId,
      WORKSPACE_EXPORT_LIMITS.recentListSize,
    );

    return records.map((record) => WorkspaceExportDto.fromDomain(record));
  }
}
