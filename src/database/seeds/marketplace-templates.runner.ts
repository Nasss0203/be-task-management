import { isEmail, isUUID } from 'class-validator';

import {
  MARKETPLACE_TEMPLATES,
  type MarketplaceTemplateDefinition,
} from './marketplace-templates.definitions';

export class MarketplaceTemplateSeedError extends Error {}

export interface MarketplaceTemplateSeedStore {
  findUserId(email: string): Promise<string | null>;
  canPublishInWorkspace(userId: string, workspaceId: string): Promise<boolean>;
  findCategoryId(slug: string): Promise<string | null>;
  findPageId(workspaceId: string, slug: string): Promise<string | null>;
  createPage(
    definition: MarketplaceTemplateDefinition,
    slug: string,
    workspaceId: string,
    userId: string,
  ): Promise<string>;
  findTemplate(
    workspaceId: string,
    userId: string,
    name: string,
  ): Promise<{
    templateId: string;
    versionId: string;
    isVersionPublished: boolean;
    isListed: boolean;
  } | null>;
  createTemplate(
    definition: MarketplaceTemplateDefinition,
    pageId: string,
    userId: string,
  ): Promise<{ templateId: string; versionId: string }>;
  publishVersion(
    templateId: string,
    versionId: string,
    userId: string,
  ): Promise<void>;
  publishListing(
    templateId: string,
    versionId: string,
    userId: string,
    categoryId?: string,
  ): Promise<void>;
  findLatestVersion(templateId: string): Promise<{
    versionId: string;
    versionNumber: number;
    isPublished: boolean;
    isColored: boolean;
    isReleased: boolean;
  }>;
  createVersion(
    templateId: string,
    pageId: string,
    userId: string,
  ): Promise<string>;
}

export function readMarketplaceTemplateEnvironment(env: NodeJS.ProcessEnv) {
  const email = env.SEED_TEMPLATE_OWNER_EMAIL?.trim() ?? '';
  const workspaceId = env.SEED_TEMPLATE_WORKSPACE_ID?.trim() ?? '';
  if (!isEmail(email)) {
    throw new MarketplaceTemplateSeedError(
      'Missing or invalid SEED_TEMPLATE_OWNER_EMAIL',
    );
  }
  if (!isUUID(workspaceId)) {
    throw new MarketplaceTemplateSeedError(
      'Missing or invalid SEED_TEMPLATE_WORKSPACE_ID',
    );
  }
  return { email, workspaceId };
}

async function findPublisherId(
  store: MarketplaceTemplateSeedStore,
  { email, workspaceId }: { email: string; workspaceId: string },
): Promise<string> {
  const userId = await store.findUserId(email);
  if (!userId) {
    throw new MarketplaceTemplateSeedError('Template owner not found');
  }
  if (!(await store.canPublishInWorkspace(userId, workspaceId))) {
    throw new MarketplaceTemplateSeedError(
      'Template owner cannot publish from this workspace',
    );
  }
  return userId;
}

export async function seedMarketplaceTemplates(
  store: MarketplaceTemplateSeedStore,
  owner: { email: string; workspaceId: string },
  definitions: MarketplaceTemplateDefinition[] = MARKETPLACE_TEMPLATES,
): Promise<string[]> {
  const { workspaceId } = owner;
  const userId = await findPublisherId(store, owner);

  const categoryIds = new Map<string, string>();
  for (const { categorySlug } of definitions) {
    const categoryId = await store.findCategoryId(categorySlug);
    if (!categoryId) {
      throw new MarketplaceTemplateSeedError(
        `Active template category not found: ${categorySlug}. Run seed:template-categories first`,
      );
    }
    categoryIds.set(categorySlug, categoryId);
  }

  const published: string[] = [];
  for (const definition of definitions) {
    let template = await store.findTemplate(
      workspaceId,
      userId,
      definition.name,
    );
    if (template?.isListed) continue;

    if (!template) {
      const slug = `seed-template-${definition.key}`;
      const pageId =
        (await store.findPageId(workspaceId, slug)) ??
        (await store.createPage(definition, slug, workspaceId, userId));
      template = {
        ...(await store.createTemplate(definition, pageId, userId)),
        isVersionPublished: false,
        isListed: false,
      };
    }

    const { templateId, versionId } = template;
    if (!template.isVersionPublished) {
      await store.publishVersion(templateId, versionId, userId);
    }
    await store.publishListing(
      templateId,
      versionId,
      userId,
      categoryIds.get(definition.categorySlug),
    );
    published.push(definition.name);
  }
  return published;
}

export async function colorListedTemplates(
  store: MarketplaceTemplateSeedStore,
  owner: { email: string; workspaceId: string },
  definitions: MarketplaceTemplateDefinition[] = MARKETPLACE_TEMPLATES,
): Promise<{ updated: string[]; skipped: string[] }> {
  const { workspaceId } = owner;
  const userId = await findPublisherId(store, owner);
  const updated: string[] = [];
  const skipped: string[] = [];

  for (const definition of definitions) {
    const template = await store.findTemplate(
      workspaceId,
      userId,
      definition.name,
    );
    if (!template?.isListed) continue;

    const { templateId } = template;
    const latest = await store.findLatestVersion(templateId);
    if (latest.isColored && latest.isReleased) continue;

    const slug = `seed-template-${definition.key}-colored`;
    let pageId = await store.findPageId(workspaceId, slug);
    const isUnfinishedUpdate = latest.isColored && pageId !== null;
    if (latest.versionNumber > 1 && !isUnfinishedUpdate) {
      skipped.push(definition.name);
      continue;
    }

    let { versionId } = latest;
    if (!isUnfinishedUpdate) {
      pageId ??= await store.createPage(definition, slug, workspaceId, userId);
      versionId = await store.createVersion(templateId, pageId, userId);
    }
    if (!isUnfinishedUpdate || !latest.isPublished) {
      await store.publishVersion(templateId, versionId, userId);
    }
    await store.publishListing(templateId, versionId, userId);
    updated.push(definition.name);
  }
  return { updated, skipped };
}
