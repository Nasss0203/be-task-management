import type { AdminLimitRequestStore } from '../../ports/admin-limit-request-store.port';
import { ListAdminLimitRequestsHandler } from './list-admin-limit-requests.handler';
import { ListAdminLimitRequestsQuery } from './list-admin-limit-requests.query';

function createHandler() {
  const list = jest.fn().mockResolvedValue([]);
  const store = { list } as unknown as AdminLimitRequestStore;

  return { handler: new ListAdminLimitRequestsHandler(store), list };
}

describe('ListAdminLimitRequestsHandler', () => {
  it('passes the status filter to the store', async () => {
    const { handler, list } = createHandler();

    await expect(
      handler.execute(new ListAdminLimitRequestsQuery('PENDING')),
    ).resolves.toEqual([]);

    expect(list).toHaveBeenCalledWith('PENDING');
  });

  it('lists every status when no filter is given', async () => {
    const { handler, list } = createHandler();

    await handler.execute(new ListAdminLimitRequestsQuery());

    expect(list).toHaveBeenCalledWith(undefined);
  });
});
