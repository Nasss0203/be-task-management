export class RequestWorkspaceExportCommand {
  constructor(
    public readonly workspaceId: string,
    public readonly actorId: string,
  ) {}
}
