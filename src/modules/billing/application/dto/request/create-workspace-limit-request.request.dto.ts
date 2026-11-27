import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import {
  REQUESTABLE_LIMIT_FEATURES,
  type RequestableLimitFeature,
} from '../../../domain/repositories/workspace-limit-request.repository';

export class CreateWorkspaceLimitRequestRequestDto {
  @IsIn(REQUESTABLE_LIMIT_FEATURES)
  featureCode: RequestableLimitFeature;

  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  requestedAmount: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}
