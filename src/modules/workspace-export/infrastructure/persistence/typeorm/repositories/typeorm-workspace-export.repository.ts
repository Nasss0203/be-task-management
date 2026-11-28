import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  In,
  LessThan,
  LessThanOrEqual,
  QueryFailedError,
  Repository,
} from 'typeorm';

import type { WorkspaceExportRepository } from '../../../../application/ports/workspace-export.repository.port';
import {
  WorkspaceExportStatus,
  type WorkspaceExport,
  type WorkspaceExportResult,
} from '../../../../domain/workspace-export';
import { WorkspaceExportOrmEntity } from '../entities/workspace-export.orm-entity';

const UNIQUE_VIOLATION = '23505';
const ACTIVE_STATUSES = [
  WorkspaceExportStatus.QUEUED,
  WorkspaceExportStatus.RUNNING,
];

@Injectable()
export class TypeOrmWorkspaceExportRepository implements WorkspaceExportRepository {
  constructor(
    @InjectRepository(WorkspaceExportOrmEntity)
    private readonly repository: Repository<WorkspaceExportOrmEntity>,
  ) {}

  async createQueued(
    workspaceId: string,
    requestedBy: string,
  ): Promise<WorkspaceExport | null> {
    try {
      const saved = await this.repository.save(
        this.repository.create({
          workspaceId,
          requestedBy,
          status: WorkspaceExportStatus.QUEUED,
        }),
      );

      return toDomain(saved);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        return null;
      }

      throw error;
    }
  }

  async findById(id: string): Promise<WorkspaceExport | null> {
    const orm = await this.repository.findOneBy({ id });

    return orm ? toDomain(orm) : null;
  }

  async listRecent(
    workspaceId: string,
    requestedBy: string,
    limit: number,
  ): Promise<WorkspaceExport[]> {
    const orms = await this.repository.find({
      where: { workspaceId, requestedBy },
      order: { createdAt: 'DESC' },
      take: limit,
    });

    return orms.map(toDomain);
  }

  async markRunning(id: string): Promise<void> {
    await this.repository.update(
      { id, status: In(ACTIVE_STATUSES) },
      { status: WorkspaceExportStatus.RUNNING, startedAt: new Date() },
    );
  }

  async markSucceeded(
    id: string,
    result: WorkspaceExportResult,
  ): Promise<void> {
    await this.repository.update(
      { id, status: In(ACTIVE_STATUSES) },
      {
        status: WorkspaceExportStatus.SUCCEEDED,
        fileKey: result.fileKey,
        fileSize: String(result.fileSize),
        pageCount: result.pageCount,
        databaseCount: result.databaseCount,
        attachmentCount: result.attachmentCount,
        skippedCount: result.skippedCount,
        errorMessage: null,
        finishedAt: new Date(),
        expiresAt: result.expiresAt,
      },
    );
  }

  async markFailed(id: string, errorMessage: string): Promise<void> {
    await this.repository.update(
      { id, status: In(ACTIVE_STATUSES) },
      {
        status: WorkspaceExportStatus.FAILED,
        errorMessage: errorMessage.slice(0, 500),
        finishedAt: new Date(),
      },
    );
  }

  async findExpired(now: Date, limit: number): Promise<WorkspaceExport[]> {
    const orms = await this.repository.find({
      where: {
        status: WorkspaceExportStatus.SUCCEEDED,
        expiresAt: LessThanOrEqual(now),
      },
      order: { expiresAt: 'ASC' },
      take: limit,
    });

    return orms.map(toDomain);
  }

  async markExpired(id: string): Promise<void> {
    await this.repository.update(
      { id, status: WorkspaceExportStatus.SUCCEEDED },
      { status: WorkspaceExportStatus.EXPIRED },
    );
  }

  async failStale(startedBefore: Date, errorMessage: string): Promise<number> {
    const result = await this.repository.update(
      { status: In(ACTIVE_STATUSES), createdAt: LessThan(startedBefore) },
      {
        status: WorkspaceExportStatus.FAILED,
        errorMessage,
        finishedAt: new Date(),
      },
    );

    return result.affected ?? 0;
  }
}

function toDomain(orm: WorkspaceExportOrmEntity): WorkspaceExport {
  return {
    id: orm.id,
    workspaceId: orm.workspaceId,
    requestedBy: orm.requestedBy,
    status: orm.status as WorkspaceExportStatus,
    fileKey: orm.fileKey,
    fileSize: orm.fileSize === null ? null : Number(orm.fileSize),
    pageCount: orm.pageCount,
    databaseCount: orm.databaseCount,
    attachmentCount: orm.attachmentCount,
    skippedCount: orm.skippedCount,
    errorMessage: orm.errorMessage,
    createdAt: orm.createdAt,
    startedAt: orm.startedAt,
    finishedAt: orm.finishedAt,
    expiresAt: orm.expiresAt,
  };
}
