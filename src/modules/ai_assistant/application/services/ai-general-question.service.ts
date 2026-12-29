import { Inject, Injectable } from '@nestjs/common';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';
import { AI_ASSISTANT_TYPES } from '../../ai-assistant.types';
import { AiConversation } from '../../domain/aggregates/ai-conversation/ai-conversation.aggregate';
import { AiMessage } from '../../domain/entities/ai-message.entity';
import { AiConversationScope } from '../../domain/enums/ai-conversation-scope.enum';
import { AiConversationStatus } from '../../domain/enums/ai-conversation-status.enum';
import { AiMessageRole } from '../../domain/enums/ai-message-role.enum';
import type { AiConversationRepository } from '../../domain/repositories/ai-conversation.repository';
import type { AiMessageRepository } from '../../domain/repositories/ai-message.repository';
import type {
  AiGeneralQuestionPort,
  AiGeneralQuestionTurn,
} from '../ports/ai-general-question.port';

export const GENERAL_QUESTION_CAPABILITY = 'GENERAL_QUESTION';

const HISTORY_TURNS = 2;
const HISTORY_QUESTION_LENGTH = 500;
const HISTORY_ANSWER_LENGTH = 1500;

const shorten = (text: string, length: number): string =>
  Array.from(text.trim()).slice(0, length).join('');

export interface AskGeneralQuestionInput {
  userId: string;
  workspaceId: string;
  requestId: string;
  instruction: string;
  currentPageId?: string | null;
  conversation: AiConversation | null;
  history?: AiGeneralQuestionTurn[];
}

export interface GeneralQuestionOutcome {
  answer: string;
  usedModel: boolean;
  conversationId: string;
  conversationSwitched: boolean;
}

@Injectable()
export class AiGeneralQuestionService {
  constructor(
    @Inject(AI_ASSISTANT_TYPES.ports.AiGeneralQuestion)
    private readonly runtime: AiGeneralQuestionPort,
    @Inject(AI_ASSISTANT_TYPES.repositories.AiConversationRepository)
    private readonly conversations: AiConversationRepository,
    @Inject(AI_ASSISTANT_TYPES.repositories.AiMessageRepository)
    private readonly messages: AiMessageRepository,
    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async recentTurns(
    conversation: AiConversation | null,
  ): Promise<AiGeneralQuestionTurn[]> {
    if (!conversation) return [];
    const latest = await this.messages.findLatestByConversationId(
      conversation.getId(),
      HISTORY_TURNS * 2,
    );
    const turns: AiGeneralQuestionTurn[] = [];
    for (let index = 0; index < latest.length; index += 2) {
      const pair = latest.slice(index, index + 2);
      const [first, second] = pair.map((message) => message.getMetadata());
      const question = pair.find((m) => m.getRole() === AiMessageRole.USER);
      const answer = pair.find((m) => m.getRole() === AiMessageRole.ASSISTANT);
      if (
        !question ||
        !answer ||
        first?.capability !== GENERAL_QUESTION_CAPABILITY ||
        second?.capability !== GENERAL_QUESTION_CAPABILITY ||
        first.requestId !== second.requestId
      )
        break;
      turns.unshift({
        question: shorten(question.getContent(), HISTORY_QUESTION_LENGTH),
        answer: shorten(answer.getContent(), HISTORY_ANSWER_LENGTH),
      });
    }
    return turns;
  }

  async answer(
    input: AskGeneralQuestionInput,
  ): Promise<GeneralQuestionOutcome> {
    const result = await this.runtime.answerGeneralQuestion({
      question: input.instruction,
      now: new Date().toISOString(),
      ...(input.history?.length ? { history: input.history } : {}),
    });
    const saved = await this.save(input, result.answer);
    return { answer: result.answer, usedModel: result.usedModel, ...saved };
  }

  private save(
    input: AskGeneralQuestionInput,
    answer: string,
  ): Promise<{ conversationId: string; conversationSwitched: boolean }> {
    return this.unitOfWork.runInTransaction(async (context) => {
      const sent = input.conversation;
      const conversation =
        sent && sent.getStatus() === AiConversationStatus.ACTIVE
          ? sent
          : await this.conversations.save(
              AiConversation.create({
                userId: input.userId,
                workspaceId: input.workspaceId,
                scope: input.currentPageId
                  ? AiConversationScope.PAGE
                  : AiConversationScope.GLOBAL,
                pageId: input.currentPageId ?? null,
                title: input.instruction.trim().slice(0, 255),
              }),
              context,
            );
      const metadata = {
        capability: GENERAL_QUESTION_CAPABILITY,
        requestId: input.requestId,
      };
      for (const [role, content] of [
        [AiMessageRole.USER, input.instruction],
        [AiMessageRole.ASSISTANT, answer],
      ] as const)
        await this.messages.save(
          AiMessage.create({
            conversationId: conversation.getId(),
            role,
            content,
            metadata,
          }),
          context,
        );
      return {
        conversationId: conversation.getId(),
        conversationSwitched: !!sent && sent.getId() !== conversation.getId(),
      };
    });
  }
}
