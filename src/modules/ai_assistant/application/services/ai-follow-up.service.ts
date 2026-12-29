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
import type { AiGeneration } from '../../domain/aggregates/ai-generation/ai-generation.aggregate';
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
  discardedMessage,
  listed,
  quote,
  resolveFollowUp,
  type FollowUp,
  type FollowUpResolution,
  type PreviousTurn,
} from './ai-follow-up';
import type { AiConversationAccessService } from './ai-conversation-access.service';

function draftPageId(generation: AiGeneration | undefined): string | null {
  const input = generation?.getInputData() as Record<string, unknown> | null;
  return typeof input?.pageId === 'string' ? input.pageId : null;
}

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
    if (
      (followUp.verb === 'DISCARD' || followUp.verb === 'DELETE') &&
      !shareToken
    ) {
      const draft = await this.latestGeneration(conversation, [
        PAGE_COMPOSITION_CAPABILITY,
        AI_MODIFICATION_PLAN_CAPABILITY,
      ]);
      if (
        draft?.getCapability() === PAGE_COMPOSITION_CAPABILITY &&
        draft.getStatus() === AiGenerationStatus.COMPLETED
      ) {
        const output = draft.getOutputData() as {
          page?: { title?: unknown };
        } | null;
        const title = output?.page?.title;
        return {
          kind: 'DISCARD',
          generationId: draft.getId(),
          message: discardedMessage(
            typeof title === 'string'
              ? `tạo trang ${quote(title)}`
              : 'tạo trang',
          ),
        };
      }
    }
    const global =
      conversation.getScope() === AiConversationScope.GLOBAL && !shareToken;
    if (conversation.getScope() !== AiConversationScope.PAGE && !global)
      return null;

    const latest = await this.latestGeneration(conversation, [
      AI_MODIFICATION_PLAN_CAPABILITY,
    ]);
    const pageId = global ? draftPageId(latest) : conversation.getPageId();
    if (!pageId) return null;
    if (global && !(await this.canReadPage(conversation, pageId))) return null;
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
    const resolution = resolveFollowUp(followUp, turn, blocks);
    return global && resolution.kind === 'SENTENCE'
      ? { ...resolution, pageId }
      : resolution;
  }

  private async latestGeneration(
    conversation: AiConversation,
    capabilities: string[],
  ): Promise<AiGeneration | undefined> {
    return (await this.generations.findByConversationId(conversation.getId()))
      .filter(
        (g) =>
          capabilities.includes(g.getCapability()) &&
          g.getStatus() !== AiGenerationStatus.DISCARDED &&
          g.getStatus() !== AiGenerationStatus.FAILED,
      )
      .sort(
        (a, b) => b.getCreatedAt().getTime() - a.getCreatedAt().getTime(),
      )[0];
  }

  private async canReadPage(
    conversation: AiConversation,
    pageId: string,
  ): Promise<boolean> {
    try {
      const page = await this.access.getReadablePage(
        conversation.getUserId(),
        pageId,
      );
      return page.getWorkspaceId() === conversation.getWorkspaceId();
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      )
        return false;
      throw error;
    }
  }

  private async addRowsToCreatedPage(
    followUp: FollowUp,
    conversation: AiConversation,
    shareToken?: string,
  ): Promise<FollowUpResolution | null> {
    const latest = await this.latestGeneration(conversation, [
      PAGE_COMPOSITION_CAPABILITY,
      AI_MODIFICATION_PLAN_CAPABILITY,
    ]);
    if (!latest) return null;
    let pageId: string | null;
    if (latest.getCapability() === PAGE_COMPOSITION_CAPABILITY) {
      if (latest.getStatus() === AiGenerationStatus.COMPLETED)
        return { kind: 'ASK', message: DRAFT_NOT_APPLIED };
      const output = latest.getOutputData();
      pageId =
        latest.getStatus() === AiGenerationStatus.APPLIED &&
        output !== null &&
        typeof output === 'object' &&
        !Array.isArray(output) &&
        typeof output.createdPageId === 'string'
          ? output.createdPageId
          : null;
    } else {
      pageId =
        conversation.getScope() === AiConversationScope.GLOBAL
          ? draftPageId(latest)
          : conversation.getPageId();
    }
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
