export class ExpireWorkspaceExportsCommand {
  constructor(public readonly now: Date = new Date()) {}
}
