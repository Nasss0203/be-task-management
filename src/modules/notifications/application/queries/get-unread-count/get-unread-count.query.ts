export class GetUnreadCountQuery {
  constructor(
    public readonly userId: string,
    public readonly workspaceId?: string,
  ) {}
}
