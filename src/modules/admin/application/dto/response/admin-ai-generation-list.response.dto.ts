import type { AdminAiGenerationItem } from '../../ports/admin-ai-reader.port';

export class AdminAiGenerationListResponseDto {
  items: AdminAiGenerationItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  since: Date;
}
