import { IsIn, IsOptional } from 'class-validator';

import {
  ADMIN_LIMIT_REQUEST_STATUSES,
  type AdminLimitRequestStatus,
} from '../../ports/admin-limit-request-store.port';

export class ListAdminLimitRequestsRequestDto {
  @IsOptional()
  @IsIn(ADMIN_LIMIT_REQUEST_STATUSES)
  status?: AdminLimitRequestStatus;
}
