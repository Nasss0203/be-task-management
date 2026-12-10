import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Readable } from 'stream';

import { CONTENT_TYPES } from 'src/modules/content/content.types';
import type { Page } from 'src/modules/content/domain/aggregates/page/page.aggregate';
import type { PageRepository } from 'src/modules/content/domain/repositories/page.repository';
import type { CreateNotificationService } from 'src/modules/notifications/application/ports/create-notification.service.port';
import {
  NotificationSenderType,
  NotificationSourceType,
  NotificationType,
} from 'src/modules/notifications/domain/entities/notification.entity';
import { NOTIFICATION_TYPES } from 'src/modules/notifications/notifications.types';
import { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';
import { PERMISSIONS } from 'src/modules/permission/constants/permission.constant';

import {
  WORKSPACE_EXPORT_LIMITS,
  WorkspaceExportLimitError,
  WorkspaceExportStatus,
  workspaceExportFileKey,
  type WorkspaceExport,
  type WorkspaceExportResult,
} from '../../../domain/workspace-export';
import { WORKSPACE_EXPORT_TYPES } from '../../../workspace-export.types';
import type {
  WorkspaceExportFileStorage,
  ZipArchiveFactory,
} from '../../ports/workspace-export-files.port';
import type { WorkspaceExportRepository } from '../../ports/workspace-export.repository.port';
import type {
  ExportAttachment,
  WorkspaceExportSource,
} from '../../ports/workspace-export-source.port';
import { buildDatabaseCsv } from '../../serializers/database-csv';
import {
  attachmentPath,
  buildPagePaths,
  databasePath,
  relativePath,
} from '../../serializers/export-layout';
import {
  buildExportReadme,
  planAttachments,
} from '../../serializers/export-readme';
import {
  buildPageMarkdown,
  type ExportLink,
} from '../../serializers/page-markdown';
import type { RunWorkspaceExportCommand } from './run-workspace-export.command';

const GENERIC_FAILURE = 'Export failed. Please try again later.';
const DAY_MS = 24 * 60 * 60 * 1000;

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  userRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { workspaceExportChanged } from 'src/modules/workspace-export/application/realtime/workspace-export-realtime.events';

@Injectable()
export class RunWorkspaceExportHandler {
  private readonly logger = new Logger(RunWorkspaceExportHandler.name);

  constructor(
    @Inject(WORKSPACE_EXPORT_TYPES.repositories.WorkspaceExportRepository)
    private readonly exports: WorkspaceExportRepository,

    @Inject(WORKSPACE_EXPORT_TYPES.ports.WorkspaceExportSource)
    private readonly source: WorkspaceExportSource,

    @Inject(WORKSPACE_EXPORT_TYPES.ports.WorkspaceExportFileStorage)
    private readonly files: WorkspaceExportFileStorage,

    @Inject(WORKSPACE_EXPORT_TYPES.ports.ZipArchiveFactory)
    private readonly zips: ZipArchiveFactory,

    @Inject(CONTENT_TYPES.repositories.PageRepository)
    private readonly pages: PageRepository,

    private readonly authorization: AuthorizationService,

    @Inject(NOTIFICATION_TYPES.services.CreateNotificationService)
    private readonly notifications: CreateNotificationService,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute({
    exportId,
    isFinalAttempt,
  }: RunWorkspaceExportCommand): Promise<void> {
    const record = await this.exports.findById(exportId);

    if (
      !record ||
      (record.status !== WorkspaceExportStatus.QUEUED &&
        record.status !== WorkspaceExportStatus.RUNNING)
    ) {
      return;
    }

    await this.exports.markRunning(exportId);
    this.announce(record);
    const tempFile = join(tmpdir(), `workspace-export-${exportId}.zip`);

    try {
      const result = await this.build(record, tempFile);
      await this.exports.markSucceeded(exportId, result);
      this.announce(record);
      await this.notify(record, true);
    } catch (error) {
      const isLimit = error instanceof WorkspaceExportLimitError;

      if (!isLimit && !isFinalAttempt) throw error;

      this.logger.error(
        `Workspace export ${exportId} failed: ${(error as Error).message}`,
      );
      await this.exports.markFailed(
        exportId,
        isLimit ? (error as Error).message : GENERIC_FAILURE,
      );
      this.announce(record);
      await this.notify(record, false);

      if (!isLimit) throw error;
    } finally {
      await rm(tempFile, { force: true });
    }
  }

  private announce(record: WorkspaceExport): void {
    this.realtime.publish(
      userRoom(record.requestedBy),
      workspaceExportChanged(record),
    );
  }

  private async build(
    record: WorkspaceExport,
    tempFile: string,
  ): Promise<WorkspaceExportResult> {
    const workspaceName = await this.source.findActiveWorkspaceName(
      record.workspaceId,
    );

    if (workspaceName === null) {
      throw new WorkspaceExportLimitError('Workspace no longer exists.');
    }

    const pages = await this.readablePages(record);
    const pagePaths = buildPagePaths(
      pages.map((page) => ({
        id: page.getId(),
        title: page.getTitle(),
        parentPageId: page.getParentPageId(),
      })),
    );
    const pageTitles = new Map(
      pages.map((page) => [page.getId(), page.getTitle().trim() || 'Untitled']),
    );
    const pageIds = [...pagePaths.keys()];

    const databases = await this.source.findDatabases(pageIds);
    const rowCount = await this.source.countRows(databases.map((db) => db.id));

    if (rowCount > WORKSPACE_EXPORT_LIMITS.maxRows) {
      throw new WorkspaceExportLimitError(
        `Export is limited to ${WORKSPACE_EXPORT_LIMITS.maxRows} database rows.`,
      );
    }

    const databaseLinks = new Map<string, ExportLink>(
      databases.map((db) => [
        db.id,
        {
          label: db.name.trim() || 'Untitled database',
          path: databasePath(db.name, db.id),
        },
      ]),
    );
    const { included, skipped } = planAttachments(
      await this.source.findAttachments(pageIds),
      WORKSPACE_EXPORT_LIMITS,
    );
    const attachmentPaths = new Map(
      included.map((file) => [file.id, attachmentPath(file.fileName, file.id)]),
    );

    const writer = this.zips.create(tempFile);
    let attachmentCount = 0;
    let size: number;

    try {
      for (const page of pages) {
        const path = pagePaths.get(page.getId()) as string;
        const linkFrom = (target: ExportLink | null) =>
          target ? { ...target, path: relativePath(path, target.path) } : null;
        const blocks = await this.source.findPageBlocks(page.getId());

        writer.addText(
          path,
          buildPageMarkdown(page.getTitle(), blocks, {
            pageLink: (id) => {
              const target = pagePaths.get(id);
              return target
                ? linkFrom({
                    label: pageTitles.get(id) as string,
                    path: target,
                  })
                : null;
            },
            databaseLink: (id) => linkFrom(databaseLinks.get(id) ?? null),
            attachmentPath: (id) => {
              const target = attachmentPaths.get(id);
              return target ? relativePath(path, target) : null;
            },
          }),
        );
      }

      const people = await this.source.findWorkspacePeople(record.workspaceId);

      for (const db of databases) {
        const rows = await this.source.findRows(db.id);
        writer.addText(
          (databaseLinks.get(db.id) as ExportLink).path,
          buildDatabaseCsv(db.properties, rows, people),
        );
      }

      for (const file of included) {
        const stream = await this.openAttachment(file);

        if (!stream) {
          skipped.push({
            fileName: file.fileName,
            reason: 'Không đọc được file',
          });
          continue;
        }

        await writer.addStream(attachmentPaths.get(file.id) as string, stream);
        attachmentCount += 1;
      }

      writer.addText(
        'README.md',
        buildExportReadme({
          workspaceName,
          exportedBy:
            (await this.source.findUserName(record.requestedBy)) ?? 'Unknown',
          exportedAt: new Date(),
          pageCount: pages.length,
          databaseCount: databases.length,
          attachmentCount,
          skipped,
        }),
      );

      size = await writer.finalize();
    } catch (error) {
      writer.abort();
      throw error;
    }

    const fileKey = workspaceExportFileKey(record.workspaceId, record.id);
    await this.files.uploadZip(fileKey, tempFile, size);

    return {
      fileKey,
      fileSize: size,
      pageCount: pages.length,
      databaseCount: databases.length,
      attachmentCount,
      skippedCount: skipped.length,
      expiresAt: new Date(
        Date.now() + WORKSPACE_EXPORT_LIMITS.retentionDays * DAY_MS,
      ),
    };
  }

  private async readablePages(record: WorkspaceExport): Promise<Page[]> {
    const candidates = await this.pages.findAccessibleByWorkspace(
      record.workspaceId,
      record.requestedBy,
    );

    if (candidates.length > WORKSPACE_EXPORT_LIMITS.maxPages) {
      throw new WorkspaceExportLimitError(
        `Export is limited to ${WORKSPACE_EXPORT_LIMITS.maxPages} pages.`,
      );
    }

    const readable: Page[] = [];

    for (const page of candidates) {
      const allowed = await this.authorization.authorize({
        userId: record.requestedBy,
        permissions: [PERMISSIONS.PAGE_READ],
        target: { type: 'page', id: page.getId() },
      });

      if (allowed) readable.push(page);
    }

    return readable;
  }

  private async openAttachment(
    file: ExportAttachment,
  ): Promise<Readable | null> {
    try {
      return await this.files.openAttachment(
        file.provider,
        file.storageKey as string,
      );
    } catch (error) {
      this.logger.warn(
        `Attachment ${file.id} could not be read: ${(error as Error).message}`,
      );
      return null;
    }
  }

  private async notify(record: WorkspaceExport, ready: boolean): Promise<void> {
    try {
      await this.notifications.createNotificationOnce(
        deliveryId(record.id, record.requestedBy),
        {
          receiverId: record.requestedBy,
          senderType: NotificationSenderType.SYSTEM,
          sourceType: NotificationSourceType.WORKSPACE,
          sourceId: record.workspaceId,
          workspaceId: record.workspaceId,
          type: ready
            ? NotificationType.WORKSPACE_EXPORT_READY
            : NotificationType.WORKSPACE_EXPORT_FAILED,
          title: ready
            ? 'Workspace export is ready'
            : 'Workspace export failed',
          message: ready
            ? 'Your export is ready to download for 7 days.'
            : 'Your workspace export could not be completed.',
          metadata: { exportId: record.id },
        },
      );
    } catch (error) {
      this.logger.warn(
        `Export ${record.id} notification failed: ${(error as Error).message}`,
      );
    }
  }
}

function deliveryId(exportId: string, receiverId: string): string {
  const hex = createHash('sha1')
    .update(`workspace-export:${exportId}:${receiverId}`)
    .digest('hex');

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `${((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}
