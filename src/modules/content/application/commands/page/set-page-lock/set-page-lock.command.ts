export class SetPageLockCommand {
  constructor(
    public readonly pageId: string,
    public readonly locked: boolean,
    public readonly actorId: string,
  ) {}
}
