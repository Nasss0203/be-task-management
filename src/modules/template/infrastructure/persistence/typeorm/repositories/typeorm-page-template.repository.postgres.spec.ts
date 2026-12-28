import { DataSource } from 'typeorm';

import {
  createUser,
  createWorkspace,
  EphemeralPostgres,
} from 'src/database/ephemeral-postgres.fixture';

import type { FindPageTemplatesFilters } from '../../../../domain/repositories/page-template.repository';
import { TemplateListScope } from '../../../../presentation/http/requests/list-page-templates.request';
import { TypeOrmPageTemplateRepository } from './typeorm-page-template.repository';

describe('Sorting public templates by feedback', () => {
  let cluster: EphemeralPostgres;
  let db: DataSource;
  let repository: TypeOrmPageTemplateRepository;

  const list = async (filters: Partial<FindPageTemplatesFilters>) => {
    const { items, hasNextPage } = await repository.findMany({
      scope: TemplateListScope.PUBLIC,
      requirePublishedVersion: true,
      limit: 20,
      ...filters,
    });
    return { items, hasNextPage, names: items.map((item) => item.getName()) };
  };

  beforeAll(async () => {
    cluster = await EphemeralPostgres.start();
    db = await cluster.connect();
    repository = new TypeOrmPageTemplateRepository(db);

    const ownerId = await createUser(db, 'owner');
    const workspaceId = await createWorkspace(db, ownerId, 'catalog');
    const buyerIds = [
      await createUser(db, 'buyer-one'),
      await createUser(db, 'buyer-two'),
    ];
    const templates = [
      { name: 'Best', ratings: [5], likes: 1 },
      { name: 'Older good', ratings: [4], likes: 2 },
      { name: 'Newer good', ratings: [3, 5], likes: 0 },
      { name: 'No feedback', ratings: [], likes: 0 },
    ];

    for (const [index, { name, ratings, likes }] of templates.entries()) {
      const [template] = await db.query<{ id: string }[]>(
        `INSERT INTO page_templates (workspace_id, name, created_by, status, visibility, created_at)
         VALUES ($1, $2, $3, 'PUBLISHED', 'PUBLIC', $4) RETURNING id`,
        [workspaceId, name, ownerId, new Date(Date.UTC(2026, 0, index + 1))],
      );
      const [version] = await db.query<{ id: string }[]>(
        `INSERT INTO page_template_versions (template_id, version_number, status, created_by)
         VALUES ($1, 1, 'PUBLISHED', $2) RETURNING id`,
        [template.id, ownerId],
      );
      await db.query(
        `INSERT INTO template_listings (template_id, status, created_by, published_version_id)
         VALUES ($1, 'PUBLISHED', $2, $3)`,
        [template.id, ownerId, version.id],
      );
      for (const [buyer, rating] of ratings.entries()) {
        await db.query(
          `INSERT INTO template_reviews (id, template_id, user_id, version_id, rating, created_at, updated_at)
           VALUES (gen_random_uuid(), $1, $2, $3, $4, now(), now())`,
          [template.id, buyerIds[buyer], version.id, rating],
        );
      }
      for (const buyerId of buyerIds.slice(0, likes)) {
        await db.query(
          `INSERT INTO template_likes (template_id, user_id) VALUES ($1, $2)`,
          [template.id, buyerId],
        );
      }
    }
  }, 120_000);

  afterAll(async () => {
    await db?.destroy();
    cluster?.stop();
  });

  it('lists only rated templates, best first, across pages', async () => {
    const first = await list({ sort: 'top_rated', limit: 2 });
    expect(first.names).toEqual(['Best', 'Newer good']);
    expect(first.hasNextPage).toBe(true);

    const last = first.items[1];
    const second = await list({
      sort: 'top_rated',
      limit: 2,
      cursor: { score: 400, createdAt: last.getCreatedAt(), id: last.getId() },
    });
    expect(second.names).toEqual(['Older good']);
    expect(second.hasNextPage).toBe(false);
  });

  it('lists only liked templates, most liked first', async () => {
    const { names } = await list({ sort: 'most_liked' });
    expect(names).toEqual(['Older good', 'Best']);
  });

  it('returns nothing when no matching template has feedback', async () => {
    const search = 'No feedback';
    expect((await list({ sort: 'top_rated', search })).names).toEqual([]);
    expect((await list({ sort: 'most_liked', search })).names).toEqual([]);
  });

  it.each([undefined, 'newest'] as const)(
    'keeps templates without feedback when the sort is %s',
    async (sort) => {
      const { names } = await list({ sort });
      expect(names).toEqual([
        'No feedback',
        'Newer good',
        'Older good',
        'Best',
      ]);
    },
  );
});
