import { passThroughAskLog } from '../ask-log/ai-ask-event-recorder.fixture';
import { AiAskService } from './ai-ask.service';

describe('AiAskService general questions (AI-GQ)', () => {
  function fixture(withService = true) {
    const classify = jest.fn().mockResolvedValue({
      result: {
        intent: 'GENERAL_QUESTION',
        writingAction: null,
        language: null,
        needsClarification: false,
      },
      provider: 'deterministic',
      model: 'intent-rules-v1',
    });
    const planner = { generate: jest.fn() };
    const assistant = { submit: jest.fn() };
    const pageQuestions = { answer: jest.fn() };
    const generalQuestions = {
      answer: jest.fn().mockResolvedValue({
        answer: 'React là thư viện JavaScript để xây giao diện.',
        usedModel: true,
        conversationId: 'conversation-1',
        conversationSwitched: false,
      }),
    };
    const service = new AiAskService(
      { classify } as never,
      { assertWorkspaceRead: jest.fn() } as never,
      { findByIdAndUserId: jest.fn() } as never,
      { execute: jest.fn() } as never,
      assistant as never,
      planner as never,
      passThroughAskLog(),
      undefined,
      pageQuestions as never,
      undefined,
      withService ? (generalQuestions as never) : undefined,
    );
    const input = {
      userId: 'actor',
      workspaceId: 'workspace-1',
      requestId: 'request-1',
      instruction: 'React là gì?',
    };
    return {
      service,
      generalQuestions,
      pageQuestions,
      planner,
      assistant,
      input,
    };
  }

  it('answers without a draft and returns the saved conversation', async () => {
    const f = fixture();
    await expect(f.service.ask(f.input)).resolves.toEqual({
      requestId: 'request-1',
      intent: 'GENERAL_QUESTION',
      status: 'ANSWERED',
      capability: 'GENERAL_QUESTION',
      conversationId: 'conversation-1',
      usedModel: true,
      assistantMessage: 'React là thư viện JavaScript để xây giao diện.',
    });
    expect(f.generalQuestions.answer).toHaveBeenCalledWith({
      userId: 'actor',
      workspaceId: 'workspace-1',
      requestId: 'request-1',
      instruction: 'React là gì?',
      currentPageId: undefined,
      conversation: null,
    });
    expect(f.pageQuestions.answer).not.toHaveBeenCalled();
    expect(f.planner.generate).not.toHaveBeenCalled();
    expect(f.assistant.submit).not.toHaveBeenCalled();
  });

  it('marks a switched conversation', async () => {
    const f = fixture();
    f.generalQuestions.answer.mockResolvedValueOnce({
      answer: 'Xin chào!',
      usedModel: true,
      conversationId: 'conversation-2',
      conversationSwitched: true,
    });
    await expect(f.service.ask(f.input)).resolves.toMatchObject({
      conversationId: 'conversation-2',
      conversationSwitched: true,
    });
  });

  it('falls back to the unsupported message without the service', async () => {
    const f = fixture(false);
    await expect(f.service.ask(f.input)).resolves.toMatchObject({
      intent: 'GENERAL_QUESTION',
      status: 'UNSUPPORTED_REQUEST',
      capability: null,
    });
  });
});
