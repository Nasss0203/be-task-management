export class PermanentlyDeleteWorkspaceCommand {
  constructor(
    public readonly userId: string,
    public readonly workspaceId: string,
  ) {}
}
