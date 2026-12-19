import { TypeOrmWorkspacePageShareCleaner } from './typeorm-workspace-page-share.cleaner';

describe('TypeOrmWorkspacePageShareCleaner', () => {
  it('reads the deleted page ids from the [rows, count] result of a DELETE … RETURNING', async () => {
    const query = jest
      .fn()
      .mockResolvedValue([
        [{ page_id: 'page-1' }, { page_id: 'page-2' }, { page_id: 'page-1' }],
        3,
      ]);

    const pageIds = await new TypeOrmWorkspacePageShareCleaner().removeSharesOf(
      'ws-1',
      'user-1',
      { query } as never,
    );

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM page_shares'),
      ['ws-1', 'user-1'],
    );
    expect(pageIds).toEqual(['page-1', 'page-2']);
  });
});
