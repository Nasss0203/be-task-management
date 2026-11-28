import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { AiGenerationStatus } from 'src/modules/ai_assistant/domain/enums/ai-generation-status.enum';

import { AdminAiPeriodRequestDto } from './admin-ai-period.request.dto';

export class ListAdminAiGenerationsRequestDto extends AdminAiPeriodRequestDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @IsOptional()
  @IsEnum(AiGenerationStatus)
  status?: AiGenerationStatus;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  capability?: string;

  @IsOptional()
  @IsUUID()
  workspaceId?: string;
}
