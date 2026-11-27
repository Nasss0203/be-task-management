import { Inject, Injectable } from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import type {
  AdminLimitRequestItem,
  AdminLimitRequestStore,
} from '../../ports/admin-limit-request-store.port';
import { ListAdminLimitRequestsQuery } from './list-admin-limit-requests.query';

@Injectable()
export class ListAdminLimitRequestsHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.LimitRequestStore)
    private readonly store: AdminLimitRequestStore,
  ) {}

  execute(
    query: ListAdminLimitRequestsQuery,
  ): Promise<AdminLimitRequestItem[]> {
    return this.store.list(query.status);
  }
}
