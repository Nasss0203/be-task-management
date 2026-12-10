import { EntityManager, Repository } from 'typeorm';
import { PageOrmEntity } from '../entities/page.orm-entity';
import { TypeOrmPageRepository } from './typeorm-page.repository';

describe('TypeOrmPageRepository', () => {
  it('counts soft-deleted pages when checking a public subdomain', async () => {
    const exists = jest.fn().mockResolvedValue(true);
    const context = {
      getRepository: () => ({ exists }),
    } as unknown as EntityManager;
    const repository = new TypeOrmPageRepository(
      {} as Repository<PageOrmEntity>,
      { notify: jest.fn() },
    );

    await expect(
      repository.existsByPublicSubdomain('page-2', context),
    ).resolves.toBe(true);

    expect(exists).toHaveBeenCalledWith({
      where: { public_subdomain: 'page-2' },
      withDeleted: true,
    });
  });

  it.each([
    'softDeleteHierarchy',
    'restoreHierarchy',
    'moveHierarchy',
  ] as const)(
    'notifies admins of a workspace change after %s',
    async (method) => {
      const query = jest.fn().mockResolvedValue([]);
      const notify = jest.fn();
      const repository = new TypeOrmPageRepository(
        {} as Repository<PageOrmEntity>,
        { notify },
      );
      const context = { query } as unknown as EntityManager;

      if (method === 'softDeleteHierarchy') {
        await repository.softDeleteHierarchy('page-1', 'user-1', context);
      } else if (method === 'restoreHierarchy') {
        await repository.restoreHierarchy('page-1', context);
      } else {
        await repository.moveHierarchy('page-1', null, null, context);
      }

      expect(query).toHaveBeenCalledTimes(1);
      expect(notify.mock.calls).toEqual([['workspaces']]);
    },
  );
});
