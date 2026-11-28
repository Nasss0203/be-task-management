import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ContentModule } from 'src/modules/content/content.module';
import { NotificationsModule } from 'src/modules/notifications/notifications.module';
import { PermissionModule } from 'src/modules/permission/permission.module';
import { StorageInfrastructureModule } from 'src/shared/infrastructure/storage/storage.module';

import { ExpireWorkspaceExportsHandler } from './application/commands/expire-workspace-exports/expire-workspace-exports.handler';
import { RequestWorkspaceExportHandler } from './application/commands/request-workspace-export/request-workspace-export.handler';
import { RunWorkspaceExportHandler } from './application/commands/run-workspace-export/run-workspace-export.handler';
import { CreateWorkspaceExportDownloadUrlHandler } from './application/queries/create-workspace-export-download-url/create-workspace-export-download-url.handler';
import { ListWorkspaceExportsHandler } from './application/queries/list-workspace-exports/list-workspace-exports.handler';
import { ArchiverZipArchiveFactory } from './infrastructure/archive/archiver-zip-archive.factory';
import { SqlWorkspaceExportSource } from './infrastructure/persistence/typeorm/adapters/sql-workspace-export-source.adapter';
import { WorkspaceExportOrmEntity } from './infrastructure/persistence/typeorm/entities/workspace-export.orm-entity';
import { TypeOrmWorkspaceExportRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-workspace-export.repository';
import { BullMqWorkspaceExportJobQueue } from './infrastructure/queue/bullmq-workspace-export-job-queue.service';
import { WORKSPACE_EXPORT_QUEUE } from './infrastructure/queue/workspace-export-queue.constants';
import { WorkspaceExportProcessor } from './infrastructure/queue/workspace-export.processor';
import { WorkspaceExportScheduler } from './infrastructure/queue/workspace-export.scheduler';
import { WorkspaceExportFileStorageAdapter } from './infrastructure/storage/workspace-export-file-storage.adapter';
import { WorkspaceExportController } from './presentation/http/controllers/workspace-export.controller';
import { WORKSPACE_EXPORT_TYPES } from './workspace-export.types';

@Module({
  imports: [
    TypeOrmModule.forFeature([WorkspaceExportOrmEntity]),
    BullModule.registerQueue({ name: WORKSPACE_EXPORT_QUEUE }),
    ContentModule,
    PermissionModule,
    NotificationsModule,
    StorageInfrastructureModule,
  ],
  controllers: [WorkspaceExportController],
  providers: [
    {
      provide: WORKSPACE_EXPORT_TYPES.repositories.WorkspaceExportRepository,
      useClass: TypeOrmWorkspaceExportRepository,
    },
    {
      provide: WORKSPACE_EXPORT_TYPES.ports.WorkspaceExportSource,
      useClass: SqlWorkspaceExportSource,
    },
    {
      provide: WORKSPACE_EXPORT_TYPES.ports.WorkspaceExportFileStorage,
      useClass: WorkspaceExportFileStorageAdapter,
    },
    {
      provide: WORKSPACE_EXPORT_TYPES.ports.ZipArchiveFactory,
      useClass: ArchiverZipArchiveFactory,
    },
    {
      provide: WORKSPACE_EXPORT_TYPES.ports.WorkspaceExportJobQueue,
      useClass: BullMqWorkspaceExportJobQueue,
    },
    {
      provide:
        WORKSPACE_EXPORT_TYPES.applications.RequestWorkspaceExportHandler,
      useClass: RequestWorkspaceExportHandler,
    },
    {
      provide: WORKSPACE_EXPORT_TYPES.applications.ListWorkspaceExportsHandler,
      useClass: ListWorkspaceExportsHandler,
    },
    {
      provide:
        WORKSPACE_EXPORT_TYPES.applications
          .CreateWorkspaceExportDownloadUrlHandler,
      useClass: CreateWorkspaceExportDownloadUrlHandler,
    },
    {
      provide: WORKSPACE_EXPORT_TYPES.applications.RunWorkspaceExportHandler,
      useClass: RunWorkspaceExportHandler,
    },
    {
      provide:
        WORKSPACE_EXPORT_TYPES.applications.ExpireWorkspaceExportsHandler,
      useClass: ExpireWorkspaceExportsHandler,
    },
    WorkspaceExportProcessor,
    WorkspaceExportScheduler,
  ],
})
export class WorkspaceExportModule {}
