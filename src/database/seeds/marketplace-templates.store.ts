import { NestFactory } from '@nestjs/core';
import { DataSource, IsNull } from 'typeorm';

import { AppModule } from '../../app.module';
import type { ContentPageProvisioningPort } from '../../modules/content/application/ports/content-page-provisioning.port';
import { CONTENT_TYPES } from '../../modules/content/content.types';
import { PageOrmEntity } from '../../modules/content/infrastructure/persistence/typeorm/entities/page.orm-entity';
import { User } from '../../modules/identity/infrastructure/persistence/typeorm/entities/user.orm-entity';
import { PublishTemplateToMarketplaceCommand } from '../../modules/marketplace/application/commands/publish-template-to-marketplace/publish-template-to-marketplace.command';
import type { PublishTemplateToMarketplaceHandler } from '../../modules/marketplace/application/commands/publish-template-to-marketplace/publish-template-to-marketplace.handler';
import { TemplateListingStatus } from '../../modules/marketplace/domain/enums/template-listing-status.enum';
import { TemplateOfferType } from '../../modules/marketplace/domain/enums/template-offer-type.enum';
import { TemplateCategoryOrmEntity } from '../../modules/marketplace/infrastructure/persistence/typeorm/entities/template-category.orm-entity';
import { TemplateListingOrmEntity } from '../../modules/marketplace/infrastructure/persistence/typeorm/entities/template-listing.orm-entity';
import { AuthorizationService } from '../../modules/permission/application/services/authorization.service';
import { PERMISSIONS } from '../../modules/permission/constants/permission.constant';
import { CreatePageTemplateCommand } from '../../modules/template/application/commands/page-template/create-page-template/create-page-template.command';
import { MARKETPLACE_TYPES } from '../../modules/marketplace/marketplace.types';
import { TEMPLATE_TYPES } from '../../modules/template/template.types';
import type { CreatePageTemplateHandler } from '../../modules/template/application/commands/page-template/create-page-template/create-page-template.handler';
import { CreateTemplateVersionCommand } from '../../modules/template/application/commands/template-version/create-template-version/create-template-version.command';
import type { CreateTemplateVersionHandler } from '../../modules/template/application/commands/template-version/create-template-version/create-template-version.handler';
import { PublishTemplateVersionCommand } from '../../modules/template/application/commands/template-version/publish-template-version/publish-template-version.command';
import { TemplateThumbnailProcessor } from '../../modules/template/infrastructure/queue/template-thumbnail.processor';
import type { PublishTemplateVersionHandler } from '../../modules/template/application/commands/template-version/publish-template-version/publish-template-version.handler';
import { TemplateVersionStatus } from '../../modules/template/domain/enums/template-version-status.enum';
import { PageTemplateBlockOrmEntity } from '../../modules/template/infrastructure/persistence/typeorm/entities/page-template-block.orm-entity';
import { PageTemplateVersionOrmEntity } from '../../modules/template/infrastructure/persistence/typeorm/entities/page-template-version.orm-entity';
import { PageTemplateOrmEntity } from '../../modules/template/infrastructure/persistence/typeorm/entities/page-template.orm-entity';
import type { MarketplaceTemplateSeedStore } from './marketplace-templates.runner';

export async function createMarketplaceTemplateSeedContext() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const resolve = <T>(token: Parameters<typeof app.get>[0]) =>
    app.get<T>(token as never, { strict: false });
  await app.get(TemplateThumbnailProcessor, { strict: false }).worker.close();
  const dataSource = app.get(DataSource);

  const store: MarketplaceTemplateSeedStore = {
    async findUserId(email) {
      const user = await dataSource
        .getRepository(User)
        .findOneBy({ email: email.toLowerCase() });
      return user?.id ?? null;
    },
    canPublishInWorkspace(userId, workspaceId) {
      return resolve<AuthorizationService>(AuthorizationService).authorize({
        userId,
        permissions: [PERMISSIONS.WORKSPACE_UPDATE],
        target: { type: 'workspace', id: workspaceId },
      });
    },
    async findCategoryId(slug) {
      const category = await dataSource
        .getRepository(TemplateCategoryOrmEntity)
        .findOneBy({ slug, isActive: true });
      return category?.id ?? null;
    },
    async findPageId(workspaceId, slug) {
      const page = await dataSource
        .getRepository(PageOrmEntity)
        .findOneBy({ workspace_id: workspaceId, slug, deletedAt: IsNull() });
      return page?.id ?? null;
    },
    async createPage(definition, slug, workspaceId, userId) {
      const { pageId } = await resolve<ContentPageProvisioningPort>(
        CONTENT_TYPES.ports.PageProvisioning,
      ).createPageFromSnapshot({
        workspaceId,
        title: definition.name,
        slug,
        icon: definition.icon,
        createdBy: userId,
        blocks: definition.blocks,
        database: definition.database,
      });
      return pageId;
    },
    async findTemplate(workspaceId, userId, name) {
      const template = await dataSource
        .getRepository(PageTemplateOrmEntity)
        .findOneBy({ workspaceId, createdBy: userId, name });
      if (!template) return null;
      const version = await dataSource
        .getRepository(PageTemplateVersionOrmEntity)
        .findOneByOrFail({ templateId: template.id, versionNumber: 1 });
      const isListed = await dataSource
        .getRepository(TemplateListingOrmEntity)
        .existsBy({
          templateId: template.id,
          status: TemplateListingStatus.PUBLISHED,
        });
      return {
        templateId: template.id,
        versionId: version.id,
        isVersionPublished: version.status === TemplateVersionStatus.PUBLISHED,
        isListed,
      };
    },
    async createTemplate(definition, pageId, userId) {
      const result = await resolve<CreatePageTemplateHandler>(
        TEMPLATE_TYPES.applications.CreatePageTemplateHandler,
      ).execute(
        new CreatePageTemplateCommand(
          pageId,
          userId,
          definition.name,
          definition.description,
          definition.icon,
        ),
      );
      return { templateId: result.template.id, versionId: result.version.id };
    },
    async publishVersion(templateId, versionId, userId) {
      await resolve<PublishTemplateVersionHandler>(
        TEMPLATE_TYPES.applications.PublishTemplateVersionHandler,
      ).execute(
        new PublishTemplateVersionCommand(templateId, versionId, userId),
      );
    },
    async publishListing(templateId, versionId, userId, categoryId) {
      await resolve<PublishTemplateToMarketplaceHandler>(
        MARKETPLACE_TYPES.applications.PublishTemplateToMarketplaceHandler,
      ).execute(
        new PublishTemplateToMarketplaceCommand(
          templateId,
          versionId,
          userId,
          TemplateOfferType.FREE,
          categoryId ? [categoryId] : undefined,
        ),
      );
    },
    async findLatestVersion(templateId) {
      const version = await dataSource
        .getRepository(PageTemplateVersionOrmEntity)
        .findOneOrFail({
          where: { templateId },
          order: { versionNumber: 'DESC' },
        });
      return {
        versionId: version.id,
        versionNumber: version.versionNumber,
        isPublished: version.status === TemplateVersionStatus.PUBLISHED,
        isColored: await dataSource
          .getRepository(PageTemplateBlockOrmEntity)
          .createQueryBuilder('block')
          .where('block.versionId = :versionId', { versionId: version.id })
          .andWhere("block.styleConfig ->> 'background_color' IS NOT NULL")
          .getExists(),
        isReleased: await dataSource
          .getRepository(TemplateListingOrmEntity)
          .existsBy({ templateId, publishedVersionId: version.id }),
      };
    },
    async createVersion(templateId, pageId, userId) {
      await dataSource
        .getRepository(PageTemplateOrmEntity)
        .update(templateId, { sourcePageId: pageId });
      const version = await resolve<CreateTemplateVersionHandler>(
        TEMPLATE_TYPES.applications.CreateTemplateVersionHandler,
      ).execute(new CreateTemplateVersionCommand(templateId, userId));
      return version.id;
    },
  };

  return { store, close: () => app.close() };
}
