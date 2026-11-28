export class WorkspaceExportDownloadUrlDto {
  constructor(
    public readonly url: string,
    public readonly expiresAt: Date,
  ) {}
}
