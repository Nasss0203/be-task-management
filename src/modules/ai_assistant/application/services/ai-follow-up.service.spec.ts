import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AiConversation } from '../../domain/aggregates/ai-conversation/ai-conversation.aggregate';
import { AiConversationScope } from '../../domain/enums/ai-conversation-scope.enum';
import { AiGenerationStatus } from '../../domain/enums/ai-generation-status.enum';
import { AI_MODIFICATION_PLAN_CAPABILITY } from '../constants/ai-modification-plan.constant';
import { PAGE_COMPOSITION_CAPABILITY } from '../constants/page-composition.constant';
import { AiFollowUpService } from './ai-follow-up.service';

const generation = (
  capability: string,
  status: AiGenerationStatus,
  outputData: unknown,
  createdAt = new Date('2026-12-07T10:00:00Z'),
) => ({
  getId: () => `gen-${capability}`,
  getCapability: () => capability,
  getStatus: () => status,
  getOutputData: () => outputData,
  getInputData: () => ({}),
  getAppliedAt: () => null,
  getCreatedAt: () => createdAt,
});

const createdPage = (createdPageId = 'page-new') =>
  generation(PAGE_COMPOSITION_CAPABILITY, AiGenerationStatus.APPLIED, {
    title: 'Ngành Marketing',
    createdPageId,
  });

function fixture(
  turns: unknown[],
  options: { tables?: string[]; pageError?: Error; workspaceId?: string } = {},
) {
  const conversation = AiConversation.create({
    id: 'conv-1',
    userId: 'actor',
    workspaceId: 'workspace-1',
    scope: AiConversationScope.GLOBAL,
  });
  const getReadablePage = options.pageError
    ? jest.fn().mockRejectedValue(options.pageError)
    : jest.fn().mockResolvedValue({
        getTitle: () => 'Ngành Marketing',
        getWorkspaceId: () => options.workspaceId ?? 'workspace-1',
      });
  const findByPageId = jest.fn().mockResolvedValue(
    (options.tables ?? ['Marketing Activities']).map((name) => ({
      getName: () => name,
    })),
  );
  const service = new AiFollowUpService(
    { findByConversationId: jest.fn().mockResolvedValue(turns) } as never,
    { findByPageId: jest.fn().mockResolvedValue([]) } as never,
    { execute: jest.fn() } as never,
    { findByPageId } as never,
    { getReadablePage } as never,
  );
  return { service, conversation, getReadablePage, findByPageId };
}

describe('adding rows to the table the previous turn created', () => {
  it('names the only table and the created Page', async () => {
    const f = fixture([createdPage()]);
    await expect(
      f.service.resolve(
        'tạo thêm dữ liệu cho bảng đi',
        f.conversation,
        'share',
      ),
    ).resolves.toEqual({
      kind: 'SENTENCE',
      instruction:
        'thêm dòng vào bảng "Marketing Activities" ở trang "Ngành Marketing"',
      understood: 'Marketing Activities',
      pageId: 'page-new',
    });
    expect(f.getReadablePage).toHaveBeenCalledWith(
      'actor',
      'page-new',
      'share',
    );
    expect(f.findByPageId).toHaveBeenCalledWith('page-new');
  });

  it('keeps the number of rows asked for', async () => {
    const f = fixture([createdPage()]);
    await expect(
      f.service.resolve('thêm 3 dòng vào bảng', f.conversation),
    ).resolves.toMatchObject({
      instruction:
        'thêm 3 dòng vào bảng "Marketing Activities" ở trang "Ngành Marketing"',
    });
  });

  it('asks which table when the Page has two', async () => {
    const f = fixture([createdPage()], { tables: ['Kênh', 'Chiến dịch'] });
    const answer = await f.service.resolve(
      'tạo thêm dữ liệu cho bảng đi',
      f.conversation,
    );
    expect(answer).toMatchObject({ kind: 'ASK' });
    expect(answer?.kind === 'ASK' && answer.message).toContain(
      '"Kênh" và "Chiến dịch"',
    );
  });

  it('asks when the Page has no table', async () => {
    const f = fixture([createdPage()], { tables: [] });
    await expect(
      f.service.resolve('thêm 2 dòng vào bảng', f.conversation),
    ).resolves.toMatchObject({ kind: 'ASK' });
  });

  it.each([
    new NotFoundException('Page not found'),
    new ForbiddenException('Page access denied'),
  ])('asks when the created Page cannot be read (%s)', async (pageError) => {
    const f = fixture([createdPage()], { pageError });
    await expect(
      f.service.resolve('thêm 2 dòng vào bảng', f.conversation),
    ).resolves.toMatchObject({ kind: 'ASK' });
    expect(f.findByPageId).not.toHaveBeenCalled();
  });

  it('asks when the created Page moved to another workspace', async () => {
    const f = fixture([createdPage()], { workspaceId: 'workspace-2' });
    await expect(
      f.service.resolve('thêm 2 dòng vào bảng', f.conversation),
    ).resolves.toMatchObject({ kind: 'ASK' });
  });

  it('keeps the old message while the draft is not applied', async () => {
    const f = fixture([
      generation(PAGE_COMPOSITION_CAPABILITY, AiGenerationStatus.COMPLETED, {
        title: 'Ngành Marketing',
      }),
    ]);
    await expect(
      f.service.resolve('thêm 2 dòng vào bảng', f.conversation),
    ).resolves.toEqual({
      kind: 'ASK',
      message:
        'Bản nháp trước chưa được áp dụng. Hãy bấm Apply trước, hoặc ghi rõ việc cần làm.',
    });
  });

  it.each([
    ['no Page was created', []],
    [
      'the Page was created before this change',
      [
        generation(PAGE_COMPOSITION_CAPABILITY, AiGenerationStatus.APPLIED, {
          title: 'Ngành Marketing',
        }),
      ],
    ],
    [
      'a later turn edited a Page',
      [
        createdPage(),
        generation(
          AI_MODIFICATION_PLAN_CAPABILITY,
          AiGenerationStatus.APPLIED,
          {},
          new Date('2026-12-07T11:00:00Z'),
        ),
      ],
    ],
  ])('leaves the sentence alone when %s', async (_case, turns) => {
    const f = fixture(turns);
    await expect(
      f.service.resolve('tạo thêm dữ liệu cho bảng đi', f.conversation),
    ).resolves.toBeNull();
    expect(f.getReadablePage).not.toHaveBeenCalled();
  });

  it('skips a discarded later draft', async () => {
    const f = fixture([
      createdPage(),
      generation(
        PAGE_COMPOSITION_CAPABILITY,
        AiGenerationStatus.DISCARDED,
        {},
        new Date('2026-12-07T11:00:00Z'),
      ),
    ]);
    await expect(
      f.service.resolve('thêm 2 dòng vào bảng', f.conversation),
    ).resolves.toMatchObject({ kind: 'SENTENCE', pageId: 'page-new' });
  });

  it('needs a conversation', async () => {
    const f = fixture([createdPage()]);
    await expect(
      f.service.resolve('thêm 2 dòng vào bảng', null),
    ).resolves.toBeNull();
  });
});
