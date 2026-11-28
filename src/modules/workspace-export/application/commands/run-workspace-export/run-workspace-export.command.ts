export class RunWorkspaceExportCommand {
  constructor(
    public readonly exportId: string,
    public readonly isFinalAttempt: boolean,
  ) {}
}
