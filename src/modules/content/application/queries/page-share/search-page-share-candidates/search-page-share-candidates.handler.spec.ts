import { SearchPageShareCandidatesHandler } from './search-page-share-candidates.handler';
import { SearchPageShareCandidatesQuery } from './search-page-share-candidates.query';

describe('SearchPageShareCandidatesHandler', () => {
  it('returns candidates without printing their details', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation();
    const candidate = {
      id: 'user-2',
      username: 'guest',
      displayName: 'Guest',
      email: 'guest@example.com',
      avatarUrl: null,
    };
    const handler = new SearchPageShareCandidatesHandler(
      { findById: jest.fn().mockResolvedValue({ id: 'page-1' }) } as never,
      { searchCandidates: jest.fn().mockResolvedValue([candidate]) } as never,
      { authorize: jest.fn().mockResolvedValue(true) } as never,
    );

    await expect(
      handler.execute(
        new SearchPageShareCandidatesQuery('user-1', 'page-1', 'guest'),
      ),
    ).resolves.toEqual([candidate]);

    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
