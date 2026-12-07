import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PageBlockRepository } from 'src/modules/content/domain/repositories/page-block.repository';
import { CONTENT_TYPES } from 'src/modules/content/content.types';
import { DATABASE_TYPES } from 'src/modules/database/database.types';
import type { DatabaseRepository } from 'src/modules/database/domain/repositories/database.repository';

import { AI_ASSISTANT_TYPES } from '../../ai-assistant.types';
import type { AiConversation } from '../../domain/aggregates/ai-conversation/ai-conversation.aggregate';
import { AiConversationScope } from '../../domain/enums/ai-conversation-scope.enum';
import { AiGenerationStatus } from '../../domain/enums/ai-generation-status.enum';
import type { AiGenerationRepository } from '../../domain/repositories/ai-generation.repository';
import { DiscardGenerationCommand } from '../commands/discard-generation/discard-generation.command';
import { DiscardGenerationHandler } from '../commands/discard-generation/discard-generation.handler';
import { AI_MODIFICATION_PLAN_CAPABILITY } from '../constants/ai-modification-plan.constant';
import { PAGE_COMPOSITION_CAPABILITY } from '../constants/page-composition.constant';
import {
  DRAFT_NOT_APPLIED,
  detectFollowUp,
  listed,
  quote,
  resolveFollowUp,
  type FollowUp,
  type FollowUpResolution,
  type PreviousTurn,
} from './ai-follow-up';
import type { AiConversationAccessService } from './ai-conversation-access.service';

const CREATED_PAGE_GONE =
  'Mình không mở được trang vừa tạo (đã bị xoá hoặc bạn không còn quyền xem). Hãy ghi rõ tên trang và tên bảng.';

@Injectable()
export class AiFollowUpService {
  constructor(
    @Inject(AI_ASSISTANT_TYPES.repositories.AiGenerationRepository)
    private readonly generations: AiGenerationRepository,
    @Inject(CONTENT_TYPES.repositories.PageBlockRepository)
    private readonly blocks: PageBlockRepository,
    private readonly discardGeneration: DiscardGenerationHandler,
    @Inject(DATABASE_TYPES.repositories.DatabaseRepository)
    private readonly databases: DatabaseRepository,
    @Inject(AI_ASSISTANT_TYPES.services.AiConversationAccess)
    private readonly access: AiConversationAccessService,
  ) {}

  async resolve(
    instruction: string,
    conversation: AiConversation | null,
    shareToken?: string,
  ): Promise<FollowUpResolution | null> {
    if (!conversation) return null;
    const followUp = detectFollowUp(instruction);
    if (!followUp) return null;
    if (followUp.verb === 'ADD_ROWS')
      return this.addRowsToCreatedPage(followUp, conversation, shareToken);
    const pageId = conversation.getPageId();
    if (conversation.getScope() !== AiConversationScope.PAGE || !pageId)
      return null;

    const latest = (
      await this.generations.findByConversationId(conversation.getId())
    )
      .filter(
        (g) =>
          g.getCapability() === AI_MODIFICATION_PLAN_CAPABILITY &&
          g.getStatus() !== AiGenerationStatus.DISCARDED &&
          g.getStatus() !== AiGenerationStatus.FAILED,
      )
      .sort(
        (a, b) => b.getCreatedAt().getTime() - a.getCreatedAt().getTime(),
      )[0];
    const output = (latest?.getOutputData() ?? {}) as Record<string, unknown>;
    const input = (latest?.getInputData() ?? {}) as Record<string, unknown>;
    const status = latest?.getStatus();
    const turn: PreviousTurn | null = latest
      ? {
          generationId: latest.getId(),
          state:
            status === AiGenerationStatus.APPLIED
              ? 'APPLIED'
              : status === AiGenerationStatus.COMPLETED &&
                  output.status === 'PLAN_READY'
                ? 'PENDING'
                : 'OTHER',
          instruction:
            typeof input.instruction === 'string' ? input.instruction : '',
          summary: typeof output.summary === 'string' ? output.summary : '',
          operations: Array.isArray(output.operations)
            ? (output.operations as PreviousTurn['operations'])
            : [],
          appliedAt: latest.getAppliedAt(),
        }
      : null;
    const blocks = (await this.blocks.findByPageId(pageId)).map((block) => {
      const content = block.getContent() as { text?: unknown } | null;
      return {
        id: block.getId(),
        type: block.getType(),
        text: typeof content?.text === 'string' ? content.text : '',
        createdAt: block.getCreatedAt(),
      };
    });
    return resolveFollowUp(followUp, turn, blocks);
  }

  private async addRowsToCreatedPage(
    followUp: FollowUp,
    conversation: AiConversation,
    shareToken?: string,
  ): Promise<FollowUpResolution | null> {
    const latest = (
      await this.generations.findByConversationId(conversation.getId())
    )
      .filter(
        (g) =>
          (g.getCapability() === PAGE_COMPOSITION_CAPABILITY ||
            g.getCapability() === AI_MODIFICATION_PLAN_CAPABILITY) &&
          g.getStatus() !== AiGenerationStatus.DISCARDED &&
          g.getStatus() !== AiGenerationStatus.FAILED,
      )
      .sort(
        (a, b) => b.getCreatedAt().getTime() - a.getCreatedAt().getTime(),
      )[0];
    if (latest?.getCapability() !== PAGE_COMPOSITION_CAPABILITY) return null;
    if (latest.getStatus() === AiGenerationStatus.COMPLETED)
      return { kind: 'ASK', message: DRAFT_NOT_APPLIED };
    const output = latest.getOutputData();
    const pageId =
      latest.getStatus() === AiGenerationStatus.APPLIED &&
      output !== null &&
      typeof output === 'object' &&
      !Array.isArray(output) &&
      typeof output.createdPageId === 'string'
        ? output.createdPageId
        : null;
    if (!pageId) return null;

    let title: string;
    try {
      const page = await this.access.getReadablePage(
        conversation.getUserId(),
        pageId,
        shareToken,
      );
      if (page.getWorkspaceId() !== conversation.getWorkspaceId())
        return { kind: 'ASK', message: CREATED_PAGE_GONE };
      title = page.getTitle();
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      )
        return { kind: 'ASK', message: CREATED_PAGE_GONE };
      throw error;
    }

    const names = (await this.databases.findByPageId(pageId)).map((database) =>
      database.getName(),
    );
    if (!names.length)
      return {
        kind: 'ASK',
        message: `Trang ${quote(title)} chưa có bảng nào. Hãy ghi rõ việc cần làm, ví dụ: thêm bảng Công việc vào trang ${quote(title)}.`,
      };
    if (names.length > 1)
      return {
        kind: 'ASK',
        message: `Trang ${quote(title)} có ${names.length} bảng: ${listed(names)}. Bạn muốn thêm dòng vào bảng nào? Ví dụ: thêm 3 dòng vào bảng ${quote(names[0])}.`,
      };
    const count = followUp.count ? `${followUp.count} ` : '';
    return {
      kind: 'SENTENCE',
      instruction: `thêm ${count}dòng vào bảng ${quote(names[0])} ở trang ${quote(title)}`,
      understood: names[0],
      pageId,
    };
  }

  async discard(
    userId: string,
    generationId: string,
    shareToken?: string,
  ): Promise<void> {
    await this.discardGeneration.execute(
      new DiscardGenerationCommand(userId, generationId, shareToken),
    );
  }
}
