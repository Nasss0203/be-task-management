import { DataSource } from 'typeorm';

import { TypeOrmUnitOfWork } from 'src/common/helper/unit-work.typeorm';
import {
  createPage,
  createUser,
  createWorkspace,
  EphemeralPostgres,
} from 'src/database/ephemeral-postgres.fixture';
import { TypeOrmActivityRepository } from 'src/modules/activity/infrastructure/persistence/typeorm/repositories/typeorm-activity.repository';
import { Activity } from 'src/modules/activity/infrastructure/persistence/typeorm/entities/activity.orm-entity';
import { BillingEntitlementService } from 'src/modules/billing/application/services/billing-entitlement.service';
import { BillingFeatureCode } from 'src/modules/billing/domain/constants/billing-feature-code.constant';
import { SqlWorkspaceUsageReader } from 'src/modules/billing/infrastructure/persistence/typeorm/adapters/sql-workspace-usage-reader.adapter';
import { BillingFeatureOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/billing-feature.orm-entity';
import { BillingPlanFeatureOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/billing-plan-feature.orm-entity';
import { BillingPlanOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/billing-plan.orm-entity';
import { WorkspaceLimitRequestOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/workspace-limit-request.orm-entity';
import { WorkspaceSubscriptionOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/workspace-subscription.orm-entity';
import { TypeOrmBillingFeatureRepository } from 'src/modules/billing/infrastructure/persistence/typeorm/repositories/typeorm-billing-feature.repository';
import { TypeOrmBillingPlanFeatureRepository } from 'src/modules/billing/infrastructure/persistence/typeorm/repositories/typeorm-billing-plan-feature.repository';
import { TypeOrmBillingPlanRepository } from 'src/modules/billing/infrastructure/persistence/typeorm/repositories/typeorm-billing-plan.repository';
import { TypeOrmWorkspaceLimitRequestRepository } from 'src/modules/billing/infrastructure/persistence/typeorm/repositories/typeorm-workspace-limit-request.repository';
import { TypeOrmWorkspaceSubscriptionRepository } from 'src/modules/billing/infrastructure/persistence/typeorm/repositories/typeorm-workspace-subscription.repository';
import { MovePageCommand } from 'src/modules/content/application/commands/page/move-page/move-page.command';
import { MovePageHandler } from 'src/modules/content/application/commands/page/move-page/move-page.handler';
import { SharePageCommand } from 'src/modules/content/application/commands/page-share/share-page/share-page.command';
import { SharePageHandler } from 'src/modules/content/application/commands/page-share/share-page/share-page.handler';
import { ContentPageProvisioningService } from 'src/modules/content/application/services/content-page-provisioning.service';
import { PublicSubdomainAllocatorService } from 'src/modules/content/application/services/public-subdomain-allocator.service';
import { PublicationHierarchySynchronizerService } from 'src/modules/content/application/services/publication-hierarchy-synchronizer.service';
import { ResourceAccessLevel } from 'src/modules/content/domain/constants/resource-access-level.constant';
import { ActivityPageActivityRecorder } from 'src/modules/content/infrastructure/activity/page-activity.recorder';
import { PageBlockOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-block.orm-entity';
import { PagePublicationOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-publication.orm-entity';
import { PageShareLinkOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-share-link.orm-entity';
import { PageOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page.orm-entity';
import { PublishedSiteOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/published-site.orm-entity';
import { TypeOrmPageBlockRepository } from 'src/modules/content/infrastructure/persistence/typeorm/repositories/typeorm-page-block.repository';
import { TypeOrmPagePublicationRepository } from 'src/modules/content/infrastructure/persistence/typeorm/repositories/typeorm-page-publication.repository';
import { TypeOrmPageShareRepository } from 'src/modules/content/infrastructure/persistence/typeorm/repositories/typeorm-page-share.repository';
import { TypeOrmPageRepository } from 'src/modules/content/infrastructure/persistence/typeorm/repositories/typeorm-page.repository';
import { TypeOrmPublishedSiteRepository } from 'src/modules/content/infrastructure/persistence/typeorm/repositories/typeorm-published-site.repository';
import { DatabaseProvisioningService } from 'src/modules/database/application/services/database-provisioning.service';
import { TemplateAnalyticsEventOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-analytics-event.orm-entity';
import { TypeOrmTemplateAnalyticsEventRepository } from 'src/modules/marketplace/infrastructure/persistence/typeorm/repositories/typeorm-template-analytics-event.repository';
import { TypeOrmTemplateEntitlementRepository } from 'src/modules/marketplace/infrastructure/persistence/typeorm/repositories/typeorm-template-entitlement.repository';
import { TypeOrmTemplateListingRepository } from 'src/modules/marketplace/infrastructure/persistence/typeorm/repositories/typeorm-template-listing.repository';
import { TypeOrmTemplateMarketplaceReleaseRepository } from 'src/modules/marketplace/infrastructure/persistence/typeorm/repositories/typeorm-template-marketplace-release.repository';
import { TeamspaceMemberOrmEntity } from 'src/modules/teamspace/infrastructure/persistence/typeorm/entities/teamspace-member.orm-entity';
import { TeamspaceOrmEntity } from 'src/modules/teamspace/infrastructure/persistence/typeorm/entities/teamspace.orm-entity';
import { UseTemplateCommand } from 'src/modules/template/application/commands/page-template/use-template/use-template.command';
import { UseTemplateHandler } from 'src/modules/template/application/commands/page-template/use-template/use-template.handler';
import { TypeOrmPageTemplateBlockRepository } from 'src/modules/template/infrastructure/persistence/typeorm/repositories/typeorm-page-template-block.repository';
import { TypeOrmPageTemplateDatabaseSnapshotRepository } from 'src/modules/template/infrastructure/persistence/typeorm/repositories/typeorm-page-template-database-snapshot.repository';
import { TypeOrmPageTemplateRepository } from 'src/modules/template/infrastructure/persistence/typeorm/repositories/typeorm-page-template.repository';
import { TypeOrmTemplateVersionRepository } from 'src/modules/template/infrastructure/persistence/typeorm/repositories/typeorm-template-version.repository';
import { WorkspaceMemberOrmEntity } from 'src/modules/workspace/infrastructure/persistence/typeorm/entities/workspace-member.orm-entity';
import { TypeOrmWorkspaceMemberRepository } from 'src/modules/workspace/infrastructure/persistence/typeorm/repositories/typeorm-workspace-member.repository';
import { AuthorizationService } from './application/services/authorization.service';
import { PERMISSIONS } from './domain/permissions/permission-code';
import { TypeOrmResourceAuthorizationReader } from './infrastructure/persistence/typeorm/adapters/resource-authorization-reader.adapter';
import { TypeOrmTeamspacePermissionReader } from './infrastructure/persistence/typeorm/adapters/teamspace-permission-reader.adapter';
import { TypeOrmWorkspacePermissionReader } from './infrastructure/persistence/typeorm/adapters/workspace-permission-reader.adapter';
import { TypeOrmPageGeneralAccessReader } from './infrastructure/persistence/typeorm/readers/typeorm-page-general-access.reader';
import { TypeOrmPageShareLinkAuthorizationReader } from './infrastructure/persistence/typeorm/readers/typeorm-page-share-link-authorization.reader';
import { TypeOrmPageSharePermissionReader } from './infrastructure/persistence/typeorm/readers/typeorm-page-share-permission.reader';

describe('Handlers on a pool with one connection', () => {
  const realtime = { publish: jest.fn() } as never;
  let cluster: EphemeralPostgres;
  let db: DataSource;
  let ownerId: string;
  let guestId: string;
  let workspaceId: string;
  let uow: TypeOrmUnitOfWork;
  let authorization: AuthorizationService;
  let pages: TypeOrmPageRepository;
  let subdomains: PublicSubdomainAllocatorService;

  beforeAll(async () => {
    cluster = await EphemeralPostgres.start();
    db = await cluster.connect({ poolSize: 1 });
    ownerId = await createUser(db, 'owner');
    guestId = await createUser(db, 'guest');
    workspaceId = await createWorkspace(db, ownerId, 'pool');

    uow = new TypeOrmUnitOfWork(db);
    const generalAccess = new TypeOrmPageGeneralAccessReader(db);
    authorization = new AuthorizationService(
      new TypeOrmWorkspacePermissionReader(
        db.getRepository(WorkspaceMemberOrmEntity),
      ),
      new TypeOrmTeamspacePermissionReader(
        db.getRepository(TeamspaceOrmEntity),
        db.getRepository(TeamspaceMemberOrmEntity),
      ),
      new TypeOrmResourceAuthorizationReader(
        db.getRepository(PageOrmEntity),
        db.getRepository(PageBlockOrmEntity),
      ),
      new TypeOrmPageSharePermissionReader(db),
      generalAccess,
      new TypeOrmPageShareLinkAuthorizationReader(
        db.getRepository(PageShareLinkOrmEntity),
        generalAccess,
        {} as never,
      ),
    );
    pages = new TypeOrmPageRepository(db.getRepository(PageOrmEntity), {
      notify: jest.fn(),
    });
    subdomains = new PublicSubdomainAllocatorService(
      pages,
      new TypeOrmPublishedSiteRepository(
        db.getRepository(PublishedSiteOrmEntity),
      ),
    );
  }, 90000);

  afterAll(async () => {
    await db?.destroy();
    cluster?.stop();
  }, 30000);

  it('moves a page under another page', async () => {
    const pageId = await createPage(db, workspaceId, ownerId, 'moved');
    const parentId = await createPage(db, workspaceId, ownerId, 'parent');

    await new MovePageHandler(
      pages,
      uow,
      authorization,
      subdomains,
      new PublicationHierarchySynchronizerService(
        pages,
        new TypeOrmPagePublicationRepository(
          db.getRepository(PagePublicationOrmEntity),
        ),
        new TypeOrmPublishedSiteRepository(
          db.getRepository(PublishedSiteOrmEntity),
        ),
      ),
      new ActivityPageActivityRecorder(
        new TypeOrmActivityRepository(db.getRepository(Activity), {
          notify: jest.fn(),
        }),
      ),
      realtime,
    ).execute(
      new MovePageCommand(ownerId, workspaceId, pageId, parentId, null),
    );

    expect((await pages.findById(pageId))!.getParentPageId()).toBe(parentId);
  });

  it('shares a page with someone outside the workspace', async () => {
    const pageId = await createPage(db, workspaceId, ownerId, 'shared');

    await new SharePageHandler(
      pages,
      new TypeOrmPageShareRepository(db),
      new TypeOrmWorkspaceMemberRepository(
        db.getRepository(WorkspaceMemberOrmEntity),
        db,
      ),
      uow,
      authorization,
      realtime,
      { notifyShared: jest.fn(() => Promise.resolve()) } as never,
    ).execute(
      new SharePageCommand(
        ownerId,
        pageId,
        guestId,
        ResourceAccessLevel.EDITOR,
      ),
    );

    await expect(
      authorization.authorize({
        userId: guestId,
        permissions: [PERMISSIONS.PAGE_UPDATE],
        target: { type: 'page', id: pageId },
      }),
    ).resolves.toBe(true);
  });

  it('uses a workspace template', async () => {
    const colleagueId = await createUser(db, 'colleague');
    await db.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role_name) VALUES ($1, $2, 'MEMBER')`,
      [workspaceId, colleagueId],
    );
    const [template] = await db.query<[{ id: string }]>(
      `INSERT INTO page_templates (workspace_id, name, created_by, status, visibility)
       VALUES ($1, 'Weekly plan', $2, 'PUBLISHED', 'WORKSPACE') RETURNING id`,
      [workspaceId, ownerId],
    );
    const [version] = await db.query<[{ id: string }]>(
      `INSERT INTO page_template_versions (template_id, version_number, status, created_by, published_at)
       VALUES ($1, 1, 'PUBLISHED', $2, now()) RETURNING id`,
      [template.id, ownerId],
    );
    await db.query(
      `INSERT INTO page_template_blocks (version_id, type, title, created_by) VALUES ($1, 'TEXT', 'Goals', $2)`,
      [version.id, ownerId],
    );
    const databases = new DatabaseProvisioningService(
      {} as never,
      {} as never,
      {} as never,
      uow,
    );

    const { pageId } = await new UseTemplateHandler(
      new TypeOrmPageTemplateRepository(db),
      new TypeOrmTemplateVersionRepository(db),
      new TypeOrmPageTemplateBlockRepository(db),
      new TypeOrmPageTemplateDatabaseSnapshotRepository(db),
      new TypeOrmTemplateEntitlementRepository(db),
      new TypeOrmTemplateListingRepository(db),
      new ContentPageProvisioningService(
        pages,
        new TypeOrmPageBlockRepository(db.getRepository(PageBlockOrmEntity)),
        uow,
        subdomains,
        {} as never,
        {} as never,
        databases,
      ),
      databases,
      uow,
      authorization,
      new TypeOrmTemplateMarketplaceReleaseRepository(db),
      {} as never,
      new TypeOrmTemplateAnalyticsEventRepository(
        db.getRepository(TemplateAnalyticsEventOrmEntity),
      ),
      realtime,
    ).execute(
      new UseTemplateCommand(template.id, version.id, workspaceId, colleagueId),
    );

    const blocks = await db.query<{ title: string }[]>(
      `SELECT title FROM page_blocks WHERE page_id = $1`,
      [pageId],
    );
    expect(blocks).toEqual([{ title: 'Goals' }]);
  });

  it('checks a plan limit inside a transaction', async () => {
    await db.query(`
      WITH plan AS (
        INSERT INTO billing_plans (id, code, name)
        VALUES (gen_random_uuid(), 'FREE', 'Free') RETURNING id
      ), feature AS (
        INSERT INTO billing_features (id, code, name, value_type)
        VALUES (gen_random_uuid(), 'MAX_MEMBERS', 'Members', 'NUMBER') RETURNING id
      )
      INSERT INTO billing_plan_features (id, plan_id, feature_id, value)
      SELECT gen_random_uuid(), plan.id, feature.id, '10' FROM plan, feature
    `);
    const entitlements = new BillingEntitlementService(
      new TypeOrmWorkspaceSubscriptionRepository(
        db.getRepository(WorkspaceSubscriptionOrmEntity),
      ),
      new TypeOrmBillingPlanRepository(db.getRepository(BillingPlanOrmEntity)),
      new TypeOrmBillingFeatureRepository(
        db.getRepository(BillingFeatureOrmEntity),
      ),
      new TypeOrmBillingPlanFeatureRepository(
        db.getRepository(BillingPlanFeatureOrmEntity),
      ),
      new SqlWorkspaceUsageReader(db),
      new TypeOrmWorkspaceLimitRequestRepository(
        db.getRepository(WorkspaceLimitRequestOrmEntity),
      ),
    );
    const invite = (increment: number) =>
      uow.runInTransaction((context) =>
        entitlements.assertWithinLimit(
          workspaceId,
          BillingFeatureCode.MAX_MEMBERS,
          increment,
          context,
        ),
      );

    await expect(invite(1)).resolves.toBeUndefined();
    await expect(invite(1_000_000)).rejects.toThrow('plan limit reached');
  });

  it('answers the same inside and outside a transaction', async () => {
    const pageId = await createPage(db, workspaceId, ownerId, 'private');
    const canUpdate = (userId: string) =>
      authorization.authorize({
        userId,
        permissions: [PERMISSIONS.PAGE_UPDATE],
        target: { type: 'page', id: pageId },
      });

    const outside = [await canUpdate(ownerId), await canUpdate(guestId)];
    const inside = await uow.runInTransaction(async () => [
      await canUpdate(ownerId),
      await canUpdate(guestId),
    ]);

    expect(outside).toEqual([true, false]);
    expect(inside).toEqual(outside);
  });

  it('fails instead of waiting forever when no connection is free', async () => {
    await db.transaction(async () => {
      await expect(db.query('SELECT 1')).rejects.toThrow(/timeout/i);
    });
  });
});
