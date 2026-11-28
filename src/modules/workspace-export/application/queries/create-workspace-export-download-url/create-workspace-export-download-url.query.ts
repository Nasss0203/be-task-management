export class CreateWorkspaceExportDownloadUrlQuery {
  constructor(
    public readonly workspaceId: string,
    public readonly exportId: string,
    public readonly actorId: string,
  ) {}
}
