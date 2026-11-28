export class ListWorkspaceExportsQuery {
  constructor(
    public readonly workspaceId: string,
    public readonly actorId: string,
  ) {}
}
