import type { AdminLimitRequestStatus } from '../../ports/admin-limit-request-store.port';

export class ListAdminLimitRequestsQuery {
  constructor(public readonly status?: AdminLimitRequestStatus) {}
}
