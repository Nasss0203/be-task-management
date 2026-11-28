import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';

import { Auth } from 'src/common/decorator/auth.decorator';
import {
  ReadRateLimit,
  WriteRateLimit,
} from 'src/common/decorator/rate-limit.decorator';
import { RequirePermissions } from 'src/common/decorator/require-permissions.decorator';
import { ResponseMessage } from 'src/common/decorator/response-message.decorator';
import { WorkspaceContext } from 'src/common/decorator/workspace-context.decorator';
import { PERMISSIONS } from 'src/modules/permission/constants/permission.constant';
import type { IAuth } from 'src/types/auth';

import { RequestWorkspaceExportHandler } from '../../../application/commands/request-workspace-export/request-workspace-export.handler';
import { CreateWorkspaceExportDownloadUrlHandler } from '../../../application/queries/create-workspace-export-download-url/create-workspace-export-download-url.handler';
import { ListWorkspaceExportsHandler } from '../../../application/queries/list-workspace-exports/list-workspace-exports.handler';
import { RequestWorkspaceExportCommand } from '../../../application/commands/request-workspace-export/request-workspace-export.command';
import { CreateWorkspaceExportDownloadUrlQuery } from '../../../application/queries/create-workspace-export-download-url/create-workspace-export-download-url.query';
import { ListWorkspaceExportsQuery } from '../../../application/queries/list-workspace-exports/list-workspace-exports.query';
import { WORKSPACE_EXPORT_TYPES } from '../../../workspace-export.types';

@Controller('workspaces/:workspaceId/exports')
export class WorkspaceExportController {
  constructor(
    @Inject(WORKSPACE_EXPORT_TYPES.applications.RequestWorkspaceExportHandler)
    private readonly requestExport: RequestWorkspaceExportHandler,

    @Inject(WORKSPACE_EXPORT_TYPES.applications.ListWorkspaceExportsHandler)
    private readonly listExports: ListWorkspaceExportsHandler,

    @Inject(
      WORKSPACE_EXPORT_TYPES.applications
        .CreateWorkspaceExportDownloadUrlHandler,
    )
    private readonly createDownloadUrl: CreateWorkspaceExportDownloadUrlHandler,
  ) {}

  @Post()
  @HttpCode(202)
  @WriteRateLimit()
  @WorkspaceContext({ source: 'param', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  @ResponseMessage('Export workspace')
  create(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Auth() auth: IAuth,
  ) {
    return this.requestExport.execute(
      new RequestWorkspaceExportCommand(workspaceId, auth.id),
    );
  }

  @Get()
  @ReadRateLimit()
  @WorkspaceContext({ source: 'param', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  list(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Auth() auth: IAuth,
  ) {
    return this.listExports.execute(
      new ListWorkspaceExportsQuery(workspaceId, auth.id),
    );
  }

  @Get(':exportId/download')
  @WriteRateLimit()
  @WorkspaceContext({ source: 'param', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  download(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('exportId', ParseUUIDPipe) exportId: string,
    @Auth() auth: IAuth,
  ) {
    return this.createDownloadUrl.execute(
      new CreateWorkspaceExportDownloadUrlQuery(workspaceId, exportId, auth.id),
    );
  }
}
