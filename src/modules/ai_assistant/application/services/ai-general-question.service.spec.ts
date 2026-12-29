import { BadGatewayException } from '@nestjs/common';
import { AiConversation } from '../../domain/aggregates/ai-conversation/ai-conversation.aggregate';
import { AiConversationScope } from '../../domain/enums/ai-conversation-scope.enum';
import { AiMessageRole } from '../../domain/enums/ai-message-role.enum';
import { AiMessage } from '../../domain/entities/ai-message.entity';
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
  const latest: AiMessage[] = [];
  const messages = {
    findLatestByConversationId: jest.fn(() => Promise.resolve(latest)),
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
  return { service, runtime, conversations, messages, latest, saved, input };
}

const conversation = AiConversation.create({
  userId: 'actor',
  workspaceId: 'workspace-1',
});

function turn(
  requestId: string,
  question: string,
  answer: string,
  capability = 'GENERAL_QUESTION',
): { user: AiMessage; assistant: AiMessage } {
  const message = (role: AiMessageRole, content: string) =>
    AiMessage.create({
      conversationId: conversation.getId(),
      role,
      content,
      metadata: { capability, requestId },
    });
  return {
    user: message(AiMessageRole.USER, question),
    assistant: message(AiMessageRole.ASSISTANT, answer),
  };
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

  it('reads the last two turns, oldest first, whatever the order inside a turn', async () => {
    const f = fixture(modelAnswer);
    const older = turn('r1', 'React là gì?', 'Một thư viện.');
    const newer = turn('r2', 'Vue là gì?', 'Một framework.');
    f.latest.push(newer.user, newer.assistant, older.assistant, older.user);
    await expect(f.service.recentTurns(conversation)).resolves.toEqual([
      { question: 'React là gì?', answer: 'Một thư viện.' },
      { question: 'Vue là gì?', answer: 'Một framework.' },
    ]);
    expect(f.messages.findLatestByConversationId).toHaveBeenCalledWith(
      conversation.getId(),
      4,
    );
  });

  it('stops at a turn that read a page, so page text is never sent', async () => {
    const f = fixture(modelAnswer);
    const page = turn('r1', 'tóm tắt trang này', 'Bí mật', 'PAGE_QUESTION');
    const general = turn('r2', 'React là gì?', 'Một thư viện.');
    f.latest.push(general.assistant, general.user, page.assistant, page.user);
    await expect(f.service.recentTurns(conversation)).resolves.toEqual([
      { question: 'React là gì?', answer: 'Một thư viện.' },
    ]);
    f.latest.splice(0, 4, page.assistant, page.user);
    await expect(f.service.recentTurns(conversation)).resolves.toEqual([]);
  });

  it('ignores messages that do not belong to the same turn', async () => {
    const f = fixture(modelAnswer);
    f.latest.push(turn('r2', 'b', 'B').assistant, turn('r1', 'a', 'A').user);
    await expect(f.service.recentTurns(conversation)).resolves.toEqual([]);
  });

  it('shortens long turns without splitting a character', async () => {
    const f = fixture(modelAnswer);
    const long = turn('r1', '😀'.repeat(600), 'a'.repeat(1600));
    f.latest.push(long.assistant, long.user);
    await expect(f.service.recentTurns(conversation)).resolves.toEqual([
      { question: '😀'.repeat(500), answer: 'a'.repeat(1500) },
    ]);
  });

  it('has no earlier turns without a conversation', async () => {
    const f = fixture(modelAnswer);
    await expect(f.service.recentTurns(null)).resolves.toEqual([]);
    expect(f.messages.findLatestByConversationId).not.toHaveBeenCalled();
  });

  it('sends the earlier turns with the question', async () => {
    const f = fixture(modelAnswer);
    const history = [{ question: 'React là gì?', answer: 'Một thư viện.' }];
    await f.service.answer({ ...f.input, history });
    expect(f.runtime.answerGeneralQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ history }),
    );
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
