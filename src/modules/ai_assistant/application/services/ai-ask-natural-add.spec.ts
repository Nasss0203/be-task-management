import { passThroughAskLog } from '../ask-log/ai-ask-event-recorder.fixture';
import { AiAskService } from './ai-ask.service';
import type { LastPageAnswer } from './ai-page-question.service';

describe('AiAskService natural add sentences (AI-EDIT-NATURAL)', () => {
  function fixture(
    titles: string[],
    last: LastPageAnswer | null = null,
    similar: string[] = [],
    intent = 'MODIFY_PAGE',
  ) {
    const classify = jest.fn().mockResolvedValue({
      result: {
        intent,
        writingAction: null,
        language: null,
        needsClarification: false,
      },
      provider: 'deterministic',
      model: 'rules',
    });
    const planner = {
      generate: jest.fn().mockResolvedValue({
        status: 'NEEDS_CLARIFICATION',
        reason: 'UNRESOLVED_PAGE',
        intent: null,
      }),
    };
    const questions = {
      lastAnswer: jest.fn().mockResolvedValue(last),
      answer: jest.fn().mockResolvedValue({ status: 'NEEDS_PAGE' }),
    };
    const service = new AiAskService(
      { classify } as never,
      {
        assertWorkspaceRead: jest.fn(),
        getReadablePage: jest.fn().mockResolvedValue({
          getWorkspaceId: () => 'workspace-1',
          getTitle: () => 'Ngành marketing',
        }),
      } as never,
      { findByIdAndUserId: jest.fn() } as never,
      { execute: jest.fn() } as never,
      { submit: jest.fn() } as never,
      planner as never,
      passThroughAskLog(),
      undefined,
      questions as never,
      {
        titlesInSentence: jest.fn().mockResolvedValue(titles),
        resolveSimilarTitles: jest
          .fn()
          .mockResolvedValue(
            similar.length
              ? { status: 'CANDIDATES', candidates: similar }
              : { status: 'NOT_FOUND', candidates: [] },
          ),
      } as never,
    );
    const ask = (instruction: string, extra = {}) =>
      service.ask({
        userId: 'actor',
        workspaceId: 'workspace-1',
        requestId: 'request-1',
        instruction,
        ...extra,
      });
    return { ask, classify, planner, questions };
  }

  const PAGE = 'Chuẩn bị báo cáo tháng';
  const suggested = {
    pageId: 'page-9',
    suggestedTodos: ['Khảo sát, đo lường', 'Viết bài'],
  };

  it('plans the full sentence and keeps what was typed', async () => {
    const f = fixture([PAGE]);
    const typed = 'thêm gửi hóa đơn vào chuẩn bị báo cáo tháng';
    await f.ask(typed);
    expect(f.planner.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        instruction: 'thêm to-do gửi hóa đơn vào trang chuẩn bị báo cáo tháng',
        typedInstruction: typed,
      }),
    );
  });

  it.each([
    ['no Page has the name', [], 'thêm đường vào cà phê'],
    ['the name is only a part', [PAGE], 'thêm đường vào báo cáo tháng'],
  ])('leaves the sentence alone when %s', async (_label, titles, typed) => {
    const f = fixture(titles);
    await f.ask(typed);
    expect(f.classify).toHaveBeenCalledWith(
      expect.objectContaining({ instruction: typed }),
    );
  });

  it('lets the planner offer Pages with a close name', async () => {
    const f = fixture([], null, ['Báo cáo tuần']);
    await f.ask('thêm gửi hóa đơn vào chuẩn bị báo cáo tháng');
    expect(f.planner.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        instruction:
          'thêm to-do gửi hóa đơn vào trang "chuẩn bị báo cáo tháng"',
      }),
    );
  });

  it.each([{}, { currentPageId: 'page-1' }])(
    'plans a task without "thêm" when a Page has exactly that name (%j)',
    async (extra) => {
      const f = fixture(['Đi chợ']);
      await f.ask('mua sữa vào đi chợ', extra);
      expect(f.planner.generate).toHaveBeenCalledWith(
        expect.objectContaining({
          instruction: 'thêm to-do mua sữa vào trang đi chợ',
        }),
      );
    },
  );

  it('neither guesses nor names a Page for a task without "thêm"', async () => {
    const f = fixture([], null, ['Đi chợ cuối tuần'], 'UNCLEAR');
    await expect(f.ask('mua sữa vào đi chợ')).resolves.toMatchObject({
      assistantMessage: expect.stringContaining('Mình chưa hiểu') as string,
    });
    expect(f.planner.generate).not.toHaveBeenCalled();
  });

  it('does not look for close names while a Page is open', async () => {
    const f = fixture([], null, ['Báo cáo tuần']);
    const typed = 'thêm gửi hóa đơn vào chuẩn bị báo cáo tháng';
    await f.ask(typed, { currentPageId: 'page-1' });
    expect(f.classify).toHaveBeenCalledWith(
      expect.objectContaining({ instruction: typed }),
    );
  });

  it.each([
    ['names the missing Page', 'thêm đường vào cà phê', {}, 'trang "cà phê"'],
    [
      'keeps the general hint while a Page is open',
      'thêm đường vào cà phê',
      { currentPageId: 'page-1' },
      'Mình chưa hiểu',
    ],
    [
      'keeps the general hint without a target',
      'abc xyz',
      {},
      'Mình chưa hiểu',
    ],
    [
      'does not echo a very long name',
      `thêm đường vào ${'cà phê '.repeat(30)}`,
      {},
      'Mình chưa hiểu',
    ],
  ])('%s', async (_label, typed, extra, text) => {
    const f = fixture([], null, [], 'UNCLEAR');
    await expect(f.ask(typed, extra)).resolves.toMatchObject({
      status: 'NEEDS_CLARIFICATION',
      reason: 'UNCLEAR_INTENT',
      assistantMessage: expect.stringContaining(text) as string,
    });
    expect(f.planner.generate).not.toHaveBeenCalled();
  });

  it('asks the last Page for suggestions without classifying', async () => {
    const f = fixture([], { pageId: 'page-9', suggestedTodos: [] });
    await f.ask('nếu thêm các nhiệm vụ thì thêm gì');
    expect(f.classify).not.toHaveBeenCalled();
    expect(f.questions.answer).toHaveBeenCalledWith(
      expect.objectContaining({
        questionKind: 'SUGGEST_TODOS',
        currentPageId: 'page-9',
      }),
    );
  });

  it('reads "trang này" as the open Page', async () => {
    const f = fixture([], suggested);
    await f.ask('nên thêm gì vào trang này', { currentPageId: 'page-1' });
    expect(f.questions.answer).toHaveBeenCalledWith(
      expect.objectContaining({ currentPageId: 'page-1' }),
    );
  });

  it('plans the suggested to-dos on their Page', async () => {
    const f = fixture([], suggested);
    await f.ask('thêm vào giúp tôi đi');
    expect(f.planner.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        instruction:
          'thêm checklist gồm "Khảo sát, đo lường", "Viết bài" vào trang "Ngành marketing"',
        typedInstruction: 'thêm vào giúp tôi đi',
        currentPageId: 'page-9',
        selectedPageId: 'page-9',
      }),
    );
  });

  it.each([
    ['nothing was suggested', null, {}, 'Bạn muốn thêm gì'],
    [
      'the last answer had no list',
      { pageId: 'page-9', suggestedTodos: [] },
      {},
      'Bạn muốn thêm gì',
    ],
    [
      'another Page is open',
      suggested,
      { currentPageId: 'page-1' },
      'thuộc một trang khác',
    ],
    [
      'a share link is used',
      suggested,
      { currentPageId: 'page-9', shareToken: 'share-token' },
      'Bạn muốn thêm gì',
    ],
  ])('asks back when %s', async (_label, last, extra, text) => {
    const f = fixture([], last);
    await expect(f.ask('thêm vào giúp tôi đi', extra)).resolves.toMatchObject({
      status: 'NEEDS_CLARIFICATION',
      capability: null,
      assistantMessage: expect.stringContaining(text) as string,
    });
    expect(f.planner.generate).not.toHaveBeenCalled();
  });
});
