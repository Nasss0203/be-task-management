import type { DataSource } from 'typeorm';

import { TypeOrmAdminAiReader } from './typeorm-admin-ai.reader';

function createReader(...results: unknown[]) {
  const query = jest.fn();
  results.forEach((result) => query.mockResolvedValueOnce(result));
  const dataSource = { query } as unknown as DataSource;

  return { reader: new TypeOrmAdminAiReader(dataSource), query };
}

const since = new Date('2026-11-01T00:00:00.000Z');

describe('TypeOrmAdminAiReader.listGenerations', () => {
  it('filters by status, capability and workspace and pages with limit and offset', async () => {
    const { reader, query } = createReader([], [{ total: 0 }]);

    await reader.listGenerations({
      since,
      page: 3,
      limit: 20,
      capability: 'writing.improve',
      workspaceId: 'workspace-1',
    });

    const [listSql, listParameters] = query.mock.calls[0] as [
      string,
      unknown[],
    ];
    expect(listSql).toContain('left(generation.error_message, 200)');
    expect(listSql).not.toContain('input_data');
    expect(listSql).not.toContain('output_data');
    expect(listSql).toContain('LIMIT $5 OFFSET $6');
    expect(listParameters).toEqual([
      since,
      null,
      'writing.improve',
      'workspace-1',
      20,
      40,
    ]);
    expect((query.mock.calls[1] as [string, unknown[]])[1]).toEqual([
      since,
      null,
      'writing.improve',
      'workspace-1',
    ]);
  });

  it('maps a generation without workspace and converts numbers and dates', async () => {
    const { reader } = createReader(
      [
        {
          id: 'generation-1',
          capability: 'GENERATE_PAGE_COMPOSITION',
          status: 'FAILED',
          provider: 'ollama',
          model: 'qwen3:4b',
          workspaceId: null,
          workspaceName: null,
          userId: 'user-1',
          username: 'nam',
          email: 'nam@example.com',
          totalTokens: '1520',
          errorCode: 'AI_RUNTIME_ERROR',
          errorMessage: 'timeout',
          createdAt: '2026-11-04T12:01:57.017Z',
          appliedAt: null,
        },
      ],
      [{ total: '1' }],
    );

    const result = await reader.listGenerations({ since, page: 1, limit: 20 });

    expect(result).toEqual({
      items: [
        {
          id: 'generation-1',
          capability: 'GENERATE_PAGE_COMPOSITION',
          status: 'FAILED',
          provider: 'ollama',
          model: 'qwen3:4b',
          workspace: null,
          user: { id: 'user-1', username: 'nam', email: 'nam@example.com' },
          totalTokens: 1520,
          errorCode: 'AI_RUNTIME_ERROR',
          errorMessage: 'timeout',
          createdAt: new Date('2026-11-04T12:01:57.017Z'),
          appliedAt: null,
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
    });
  });
});

describe('TypeOrmAdminAiReader.getOverview', () => {
  it('reads every section from the period start and converts the numbers', async () => {
    const { reader, query } = createReader(
      [{ status: 'FAILED', count: '25' }],
      [{ prompt: '100', completion: '50', total: '150' }],
      [],
      [
        {
          date: '2026-11-01',
          total: '2',
          failed: '1',
          promptTokens: '100',
          completionTokens: '50',
        },
      ],
      [{ capability: 'writing.improve', total: '3', failed: '0' }],
      [
        {
          provider: 'ollama',
          model: 'qwen3:4b',
          requests: '6',
          totalTokens: '15636',
        },
      ],
      [{ workspaceId: null, name: null, generations: '4', totalTokens: '0' }],
      [{ errorCode: 'AI_RUNTIME_ERROR', count: '20' }],
      [{ status: 'ERROR', count: '8' }],
    );

    const result = await reader.getOverview(since);

    expect(query).toHaveBeenCalledTimes(9);
    query.mock.calls.forEach((call) => {
      expect((call as [string, unknown[]])[1]).toEqual([since]);
    });
    expect(result).toEqual({
      generationsByStatus: [{ status: 'FAILED', count: 25 }],
      tokens: { prompt: 100, completion: 50, total: 150 },
      costs: [],
      byDay: [
        {
          date: '2026-11-01',
          total: 2,
          failed: 1,
          promptTokens: 100,
          completionTokens: 50,
        },
      ],
      byCapability: [{ capability: 'writing.improve', total: 3, failed: 0 }],
      byModel: [
        {
          provider: 'ollama',
          model: 'qwen3:4b',
          requests: 6,
          totalTokens: 15636,
        },
      ],
      topWorkspaces: [
        { workspaceId: null, name: null, generations: 4, totalTokens: 0 },
      ],
      topErrors: [{ errorCode: 'AI_RUNTIME_ERROR', count: 20 }],
      askEvents: [{ status: 'ERROR', count: 8 }],
    });
  });

  it('only sums usage rows that have an estimated cost', async () => {
    const { reader, query } = createReader(
      [],
      [{ prompt: 0, completion: 0, total: 0 }],
      [{ currency: 'USD', amount: '0.0125' }],
      [],
      [],
      [],
      [],
      [],
      [],
    );

    const result = await reader.getOverview(since);

    expect((query.mock.calls[2] as [string])[0]).toContain(
      'estimated_cost IS NOT NULL',
    );
    expect(result.costs).toEqual([{ currency: 'USD', amount: 0.0125 }]);
  });
});
