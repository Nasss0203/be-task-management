import { PageBlockType } from '../../shared/domain/page-block-type.enum';
import { buildPresetDatabaseSnapshot } from '../../modules/content/application/services/page-presets';
import { MARKETPLACE_TEMPLATES } from './marketplace-templates.definitions';
import {
  readMarketplaceTemplateEnvironment,
  seedMarketplaceTemplates,
  type MarketplaceTemplateSeedStore,
} from './marketplace-templates.runner';

const owner = {
  email: 'owner@example.test',
  workspaceId: '3f2b8a52-6a1d-4c1e-9c55-0f6a4d9b2e11',
};

function createStore() {
  const pages = new Map<string, string>();
  const templates = new Map<
    string,
    {
      templateId: string;
      versionId: string;
      isVersionPublished: boolean;
      isListed: boolean;
    }
  >();
  const find = (templateId: string) =>
    [...templates.values()].find((item) => item.templateId === templateId)!;
  const store = {
    findUserId: jest.fn(() => Promise.resolve<string | null>('user')),
    canPublishInWorkspace: jest.fn(() => Promise.resolve(true)),
    findCategoryId: jest.fn((slug: string) =>
      Promise.resolve<string | null>(`category-${slug}`),
    ),
    findPageId: jest.fn((_: string, slug: string) =>
      Promise.resolve(pages.get(slug) ?? null),
    ),
    createPage: jest.fn((_: unknown, slug: string) => {
      pages.set(slug, `page-${slug}`);
      return Promise.resolve(`page-${slug}`);
    }),
    findTemplate: jest.fn((_: string, __: string, name: string) => {
      const found = templates.get(name);
      return Promise.resolve(found ? { ...found } : null);
    }),
    createTemplate: jest.fn(({ name }: { name: string }) => {
      const ids = { templateId: `t-${name}`, versionId: `v-${name}` };
      templates.set(name, {
        ...ids,
        isVersionPublished: false,
        isListed: false,
      });
      return Promise.resolve(ids);
    }),
    publishVersion: jest.fn((templateId: string) => {
      find(templateId).isVersionPublished = true;
      return Promise.resolve();
    }),
    publishListing: jest.fn((templateId: string) => {
      find(templateId).isListed = true;
      return Promise.resolve();
    }),
  } satisfies MarketplaceTemplateSeedStore;
  return store;
}

describe('marketplace template seed', () => {
  it('declares unique block ids with resolvable parents and database values', () => {
    for (const definition of MARKETPLACE_TEMPLATES) {
      const ids = definition.blocks.map((block) => block.sourceId);
      expect(new Set(ids).size).toBe(ids.length);
      for (const block of definition.blocks) {
        if (block.parentSourceId) expect(ids).toContain(block.parentSourceId);
        expect(block.type).not.toBe(PageBlockType.DATABASE_VIEW);
      }
      if (!definition.database) continue;
      const snapshot = buildPresetDatabaseSnapshot(
        definition.database,
        '2026-12-03',
      );
      const options = snapshot.properties.flatMap((property) =>
        property.options.map((option) => option.sourceId),
      );
      for (const value of snapshot.rows.flatMap((row) => row.values)) {
        if (
          typeof value.value === 'string' &&
          value.value.startsWith('option:')
        )
          expect(options).toContain(value.value);
      }
    }
  });

  it('meets the content standard', () => {
    const names = MARKETPLACE_TEMPLATES.map((item) => item.name);
    const keys = MARKETPLACE_TEMPLATES.map((item) => item.key);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(keys).size).toBe(keys.length);
    for (const { blocks, database } of MARKETPLACE_TEMPLATES) {
      const types = blocks.map((block) => block.type);
      expect(blocks.length).toBeGreaterThanOrEqual(20);
      expect(
        types.filter((type) => type === PageBlockType.HEADER).length,
      ).toBeGreaterThanOrEqual(4);
      expect(new Set(types).size).toBeGreaterThanOrEqual(4);
      if (!database) continue;
      expect(database.properties.length).toBeGreaterThanOrEqual(5);
      expect(database.rows.length).toBeGreaterThanOrEqual(8);
      expect(database.views.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('covers every category with at least two templates and at least one database', () => {
    const categories = new Map<string, typeof MARKETPLACE_TEMPLATES>();
    for (const item of MARKETPLACE_TEMPLATES) {
      categories.set(item.categorySlug, [
        ...(categories.get(item.categorySlug) ?? []),
        item,
      ]);
    }
    expect(categories.size).toBe(15);
    for (const templates of categories.values()) {
      expect(templates.length).toBeGreaterThanOrEqual(2);
      expect(templates.some((item) => item.database)).toBe(true);
    }
  });

  it('publishes every template once', async () => {
    const store = createStore();

    await expect(seedMarketplaceTemplates(store, owner)).resolves.toHaveLength(
      MARKETPLACE_TEMPLATES.length,
    );
    await expect(seedMarketplaceTemplates(store, owner)).resolves.toEqual([]);

    expect(store.createPage).toHaveBeenCalledTimes(
      MARKETPLACE_TEMPLATES.length,
    );
    expect(store.createTemplate).toHaveBeenCalledTimes(
      MARKETPLACE_TEMPLATES.length,
    );
    expect(store.publishListing).toHaveBeenCalledTimes(
      MARKETPLACE_TEMPLATES.length,
    );
  });

  it.each(['createTemplate', 'publishVersion', 'publishListing'] as const)(
    'finishes without duplicates after %s fails',
    async (step) => {
      const store = createStore();
      store[step].mockRejectedValueOnce(new Error('boom'));

      await expect(seedMarketplaceTemplates(store, owner)).rejects.toThrow(
        'boom',
      );
      await seedMarketplaceTemplates(store, owner);

      expect(store.createPage).toHaveBeenCalledTimes(
        MARKETPLACE_TEMPLATES.length,
      );
      expect(store.createTemplate).toHaveBeenCalledTimes(
        MARKETPLACE_TEMPLATES.length + (step === 'createTemplate' ? 1 : 0),
      );
    },
  );

  it('writes nothing when a category is missing', async () => {
    const store = createStore();
    store.findCategoryId.mockResolvedValueOnce(null);

    await expect(seedMarketplaceTemplates(store, owner)).rejects.toThrow(
      'seed:template-categories',
    );
    expect(store.createPage).not.toHaveBeenCalled();
  });

  it('writes nothing when the owner cannot publish', async () => {
    const store = createStore();
    store.canPublishInWorkspace.mockResolvedValueOnce(false);

    await expect(seedMarketplaceTemplates(store, owner)).rejects.toThrow(
      'cannot publish',
    );
    expect(store.createPage).not.toHaveBeenCalled();
  });

  it('requires a valid owner email and workspace id', () => {
    expect(() => readMarketplaceTemplateEnvironment({})).toThrow(
      'SEED_TEMPLATE_OWNER_EMAIL',
    );
    expect(() =>
      readMarketplaceTemplateEnvironment({
        SEED_TEMPLATE_OWNER_EMAIL: owner.email,
        SEED_TEMPLATE_WORKSPACE_ID: 'nope',
      }),
    ).toThrow('SEED_TEMPLATE_WORKSPACE_ID');
  });
});
