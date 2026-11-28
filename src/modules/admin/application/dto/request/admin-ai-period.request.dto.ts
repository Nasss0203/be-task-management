import { Type } from 'class-transformer';
import { IsIn } from 'class-validator';

import {
  ADMIN_AI_PERIOD_DAYS,
  type AdminAiPeriodDays,
} from '../../ports/admin-ai-reader.port';

export class AdminAiPeriodRequestDto {
  @Type(() => Number)
  @IsIn(ADMIN_AI_PERIOD_DAYS)
  days: AdminAiPeriodDays = 30;
}
