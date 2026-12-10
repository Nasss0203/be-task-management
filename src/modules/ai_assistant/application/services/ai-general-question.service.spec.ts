import { BadGatewayException } from '@nestjs/common';
import { AiConversation } from '../../domain/aggregates/ai-conversation/ai-conversation.aggregate';
import { AiConversationScope } from '../../domain/enums/ai-conversation-scope.enum';
import { AiMessageRole } from '../../domain/enums/ai-message-role.enum';
import type { AiMessage } from '../../domain/entities/ai-message.entity';
import {
  AiGeneralQuestionService,
  type AskGeneralQuestionInput,
} from './ai-general-question.service';

function fixture(runtimeAnswer: Promise<unknown>) {
  const runtime = {
    answerGeneralQuestion: jest
      .fn<Promise<unknown>, [{ question: string; now: string }]>()
      .mockReturnValue(runtimeAnswer),
  };
  const conversations = {
    save: jest.fn((conversation: AiConversation) =>
      Promise.resolve(conversation),
    ),
  };
  const saved: AiMessage[] = [];
  const messages = {
    save: jest.fn((message: AiMessage) => {
      saved.push(message);
      return Promise.resolve(message);
    }),
  };
  const unitOfWork = {
    runInTransaction: jest.fn((work: (context: unknown) => unknown) =>
      Promise.resolve(work('tx')),
    ),
  };
  const service = new AiGeneralQuestionService(
    runtime as never,
    conversations as never,
    messages as never,
    unitOfWork as never,
  );
  const input: AskGeneralQuestionInput = {
    userId: 'actor',
    workspaceId: 'workspace-1',
    requestId: 'request-1',
    instruction: 'React là gì?',
    conversation: null,
  };
  return { service, runtime, conversations, saved, input };
}

const modelAnswer = Promise.resolve({
  answer: 'React là thư viện JavaScript để xây giao diện.',
  usedModel: true,
  provider: 'ollama',
  model: 'qwen3:4b-instruct',
});

describe('AiGeneralQuestionService (AI-GQ)', () => {
  it('sends the question with the current time and saves both turns', async () => {
    const f = fixture(modelAnswer);
    const outcome = await f.service.answer(f.input);

    const sent = f.runtime.answerGeneralQuestion.mock.calls[0][0];
    expect(sent.question).toBe('React là gì?');
    expect(Number.isNaN(Date.parse(sent.now))).toBe(false);
    expect(sent.now.endsWith('Z')).toBe(true);
    expect(outcome).toEqual({
      answer: 'React là thư viện JavaScript để xây giao diện.',
      usedModel: true,
      conversationId: expect.any(String) as string,
      conversationSwitched: false,
    });
    const created = f.conversations.save.mock.calls[0][0];
    expect(created.getScope()).toBe(AiConversationScope.GLOBAL);
    expect(created.getId()).toBe(outcome.conversationId);
    expect(
      f.saved.map((message) => [message.getRole(), message.getContent()]),
    ).toEqual([
      [AiMessageRole.USER, 'React là gì?'],
      [
        AiMessageRole.ASSISTANT,
        'React là thư viện JavaScript để xây giao diện.',
      ],
    ]);
    expect(f.saved[0].getMetadata()).toMatchObject({
      capability: 'GENERAL_QUESTION',
      requestId: 'request-1',
    });
  });

  it('opens a PAGE conversation when asked from a page', async () => {
    const f = fixture(modelAnswer);
    await f.service.answer({ ...f.input, currentPageId: 'page-1' });
    const created = f.conversations.save.mock.calls[0][0];
    expect(created.getScope()).toBe(AiConversationScope.PAGE);
    expect(created.getPageId()).toBe('page-1');
  });

  it('keeps the conversation that was sent', async () => {
    const f = fixture(modelAnswer);
    const conversation = AiConversation.create({
      userId: 'actor',
      workspaceId: 'workspace-1',
    });
    const outcome = await f.service.answer({ ...f.input, conversation });
    expect(f.conversations.save).not.toHaveBeenCalled();
    expect(outcome.conversationId).toBe(conversation.getId());
    expect(outcome.conversationSwitched).toBe(false);
  });

  it('saves nothing when the AI service fails', async () => {
    const f = fixture(
      Promise.reject(
        new BadGatewayException('AI service returned an invalid response'),
      ),
    );
    await expect(f.service.answer(f.input)).rejects.toThrow(
      BadGatewayException,
    );
    expect(f.saved).toEqual([]);
    expect(f.conversations.save).not.toHaveBeenCalled();
  });
});
