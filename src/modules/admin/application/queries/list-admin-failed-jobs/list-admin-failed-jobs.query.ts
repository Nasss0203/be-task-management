export class ListAdminFailedJobsQuery {
  constructor(
    public readonly queue: string,
    public readonly page: number,
    public readonly limit: number,
  ) {}
}
