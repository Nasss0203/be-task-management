import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AI_ASSISTANT_TYPES } from '../../../ai-assistant.types';
import type { AiConversationRepository } from '../../../domain/repositories/ai-conversation.repository';
import type { AiMessageRepository } from '../../../domain/repositories/ai-message.repository';
import type { AiConversation } from '../../../domain/aggregates/ai-conversation/ai-conversation.aggregate';
import type { AiMessage } from '../../../domain/entities/ai-message.entity';
import { AiConversationScope } from '../../../domain/enums/ai-conversation-scope.enum';
import { AiMessageRole } from '../../../domain/enums/ai-message-role.enum';
import { AiMessageResponseDto } from '../../dto/response/ai-message.response.dto';
import type { AiHistoryPageResponseDto } from '../../dto/response/ai-history-page.response.dto';
import { AiConversationAccessService } from '../../services/ai-conversation-access.service';
import { PAGE_QUESTION_CAPABILITY } from '../../services/ai-page-question.service';
import {
  decodeAiHistoryCursor,
  encodeAiHistoryCursor,
} from '../ai-history-cursor';
import { ListConversationMessagesQuery } from './list-conversation-messages.query';

const HIDDEN_PAGE_ANSWER =
  'Không còn xem được câu trả lời này: trang đã bị xoá hoặc bạn không còn quyền xem.';

@Injectable()
export class ListConversationMessagesHandler {
  constructor(
    @Inject(AI_ASSISTANT_TYPES.repositories.AiConversationRepository)
    private readonly conversationRepository: AiConversationRepository,
    @Inject(AI_ASSISTANT_TYPES.repositories.AiMessageRepository)
    private readonly messageRepository: AiMessageRepository,
    @Inject(AI_ASSISTANT_TYPES.services.AiConversationAccess)
    private readonly accessService: AiConversationAccessService,
  ) {}

  async execute(
    query: ListConversationMessagesQuery,
  ): Promise<AiHistoryPageResponseDto<AiMessageResponseDto>> {
    const conversation = await this.conversationRepository.findByIdAndUserId(
      query.conversationId,
      query.userId,
    );

    if (!conversation) {
      throw new NotFoundException('AI conversation not found');
    }

    await this.accessService.assertCanRead(
      conversation,
      query.userId,
      query.shareToken,
    );

    const limit = Math.min(Math.max(query.options.limit ?? 100, 1), 200);
    const messages = await this.messageRepository.findByConversationId(
      query.conversationId,
      {
        limit: limit + 1,
        cursor: query.options.cursor
          ? decodeAiHistoryCursor(query.options.cursor)
          : undefined,
      },
    );
    const batch = messages.slice(0, limit);
    const lastMessage = batch[batch.length - 1];
    const hiddenPageIds = await this.hiddenPageIds(conversation, batch);
    return {
      items: batch.map((message) => {
        const item = AiMessageResponseDto.fromDomain(message);
        const pageId = answeredPageId(message);
        return pageId && hiddenPageIds.has(pageId)
          ? { ...item, content: HIDDEN_PAGE_ANSWER }
          : item;
      }),
      nextCursor:
        messages.length > limit && lastMessage
          ? encodeAiHistoryCursor({
              createdAt: lastMessage.getCreatedAt(),
              id: lastMessage.getId(),
            })
          : null,
    };
  }

  private async hiddenPageIds(
    conversation: AiConversation,
    messages: AiMessage[],
  ): Promise<Set<string>> {
    if (conversation.getScope() !== AiConversationScope.GLOBAL)
      return new Set();
    const pageIds = new Set(
      messages.map(answeredPageId).filter((id) => id !== null),
    );
    const hidden = new Set<string>();
    for (const pageId of pageIds)
      if (
        !(await this.accessService.canReadPage(
          conversation.getUserId(),
          pageId,
        ))
      )
        hidden.add(pageId);
    return hidden;
  }
}

function answeredPageId(message: AiMessage): string | null {
  const metadata = message.getMetadata();
  return message.getRole() === AiMessageRole.ASSISTANT &&
    metadata?.capability === PAGE_QUESTION_CAPABILITY &&
    typeof metadata.pageId === 'string'
    ? metadata.pageId
    : null;
}
