import type {
  AdminAiOverviewData,
  AdminAiReader,
} from '../../ports/admin-ai-reader.port';
import { GetAdminAiOverviewHandler } from './get-admin-ai-overview.handler';
import { GetAdminAiOverviewQuery } from './get-admin-ai-overview.query';

function overviewData(
  overrides: Partial<AdminAiOverviewData> = {},
): AdminAiOverviewData {
  return {
    generationsByStatus: [],
    tokens: { prompt: 0, completion: 0, total: 0 },
    costs: [],
    byDay: [],
    byCapability: [],
    byModel: [],
    topWorkspaces: [],
    topErrors: [],
    askEvents: [],
    ...overrides,
  };
}

function createHandler(data: AdminAiOverviewData) {
  const getOverview = jest.fn().mockResolvedValue(data);
  const reader = { getOverview } as unknown as AdminAiReader;

  return { handler: new GetAdminAiOverviewHandler(reader), getOverview };
}

describe('GetAdminAiOverviewHandler', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T15:30:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts the period at UTC midnight of the first day', async () => {
    const { handler, getOverview } = createHandler(overviewData());

    const result = await handler.execute(new GetAdminAiOverviewQuery(7));

    expect(getOverview).toHaveBeenCalledWith(
      new Date('2026-11-22T00:00:00.000Z'),
    );
    expect(result.since).toEqual(new Date('2026-11-22T00:00:00.000Z'));
    expect(result.days).toBe(7);
  });

  it('counts applied, completed and discarded as succeeded and leaves processing out of the rate', async () => {
    const { handler } = createHandler(
      overviewData({
        generationsByStatus: [
          { status: 'FAILED', count: 25 },
          { status: 'APPLIED', count: 9 },
          { status: 'COMPLETED', count: 3 },
          { status: 'DISCARDED', count: 3 },
          { status: 'PROCESSING', count: 2 },
        ],
      }),
    );

    const result = await handler.execute(new GetAdminAiOverviewQuery(90));

    expect(result.generations).toMatchObject({
      total: 42,
      failed: 25,
      processing: 2,
      succeeded: 15,
      successRate: 15 / 40,
    });
  });

  it('returns zeros, a null rate and an untracked cost when there is no data', async () => {
    const { handler } = createHandler(overviewData());

    const result = await handler.execute(new GetAdminAiOverviewQuery(30));

    expect(result.generations).toMatchObject({
      total: 0,
      failed: 0,
      succeeded: 0,
      successRate: null,
    });
    expect(result.cost).toEqual({ tracked: false, totals: [] });
  });

  it('marks the cost as tracked when any usage has an estimated cost', async () => {
    const { handler } = createHandler(
      overviewData({ costs: [{ currency: 'USD', amount: 1.25 }] }),
    );

    const result = await handler.execute(new GetAdminAiOverviewQuery(30));

    expect(result.cost).toEqual({
      tracked: true,
      totals: [{ currency: 'USD', amount: 1.25 }],
    });
  });
});
