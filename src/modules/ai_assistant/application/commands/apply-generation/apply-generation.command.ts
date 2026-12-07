export class ApplyGenerationCommand {
  constructor(
    public readonly userId: string,
    public readonly generationId: string,
    public readonly appliedResult?: Record<string, unknown>,
  ) {}
}
