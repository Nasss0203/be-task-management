export const WORKSPACE_EXPORT_TYPES = {
  repositories: {
    WorkspaceExportRepository: Symbol('WorkspaceExportRepository'),
  },
  ports: {
    WorkspaceExportSource: Symbol('WorkspaceExportSource'),
    WorkspaceExportFileStorage: Symbol('WorkspaceExportFileStorage'),
    ZipArchiveFactory: Symbol('ZipArchiveFactory'),
    WorkspaceExportJobQueue: Symbol('WorkspaceExportJobQueue'),
  },
  applications: {
    RequestWorkspaceExportHandler: Symbol('RequestWorkspaceExportHandler'),
    ListWorkspaceExportsHandler: Symbol('ListWorkspaceExportsHandler'),
    CreateWorkspaceExportDownloadUrlHandler: Symbol(
      'CreateWorkspaceExportDownloadUrlHandler',
    ),
    RunWorkspaceExportHandler: Symbol('RunWorkspaceExportHandler'),
    ExpireWorkspaceExportsHandler: Symbol('ExpireWorkspaceExportsHandler'),
  },
} as const;
