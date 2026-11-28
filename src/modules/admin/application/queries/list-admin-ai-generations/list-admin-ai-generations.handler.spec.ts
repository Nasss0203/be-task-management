import { AiGenerationStatus } from 'src/modules/ai_assistant/domain/enums/ai-generation-status.enum';

import type { AdminAiReader } from '../../ports/admin-ai-reader.port';
import { ListAdminAiGenerationsHandler } from './list-admin-ai-generations.handler';
import { ListAdminAiGenerationsQuery } from './list-admin-ai-generations.query';

function createHandler(total = 0) {
  const listGenerations = jest.fn().mockResolvedValue({
    items: [],
    total,
    page: 1,
    limit: 20,
  });
  const reader = { listGenerations } as unknown as AdminAiReader;

  return {
    handler: new ListAdminAiGenerationsHandler(reader),
    listGenerations,
  };
}

describe('ListAdminAiGenerationsHandler', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T01:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('passes the period start and filters to the reader', async () => {
    const { handler, listGenerations } = createHandler();

    await handler.execute(
      new ListAdminAiGenerationsQuery(
        30,
        2,
        50,
        AiGenerationStatus.FAILED,
        'writing.improve',
        'workspace-1',
      ),
    );

    expect(listGenerations).toHaveBeenCalledWith({
      since: new Date('2026-10-30T00:00:00.000Z'),
      page: 2,
      limit: 50,
      status: AiGenerationStatus.FAILED,
      capability: 'writing.improve',
      workspaceId: 'workspace-1',
    });
  });

  it('computes total pages from the filtered total', async () => {
    const { handler } = createHandler(41);

    const result = await handler.execute(
      new ListAdminAiGenerationsQuery(7, 1, 20),
    );

    expect(result.totalPages).toBe(3);
  });
});
