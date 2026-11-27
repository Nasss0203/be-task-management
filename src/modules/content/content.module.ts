import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DatabaseModule } from 'src/database/database.module';
import { BillingModule } from 'src/modules/billing/billing.module';
import { DatabaseModule as BusinessDatabaseModule } from 'src/modules/database/database.module';
import { PermissionModule } from 'src/modules/permission/permission.module';
import { WorkspaceModule } from 'src/modules/workspace/workspace.module';

import { AddDatabaseViewToBlockHandler } from './application/commands/page-block/add-database-view-to-block/add-database-view-to-block.handler';
import { CreatePageBlockHandler } from './application/commands/page-block/create-page-block/create-page-block.handler';
import { DeletePageBlockHandler } from './application/commands/page-block/delete-page-block/delete-page-block.handler';
import { MovePageBlockHandler } from './application/commands/page-block/move-page-block/move-page-block.handler';
import { ReorderPageBlockHandler } from './application/commands/page-block/reorder-page-block/reorder-page-block.handler';
import { RestorePageBlockHandler } from './application/commands/page-block/restore-page-block/restore-page-block.handler';
import { DuplicatePageBlockHandler } from './application/commands/page-block/duplicate-page-block/duplicate-page-block.handler';
import { CreatePageBlockColumnsHandler } from './application/commands/page-block/create-page-block-columns/create-page-block-columns.handler';
import { UpdatePageBlockHandler } from './application/commands/page-block/update-page-block/update-page-block.handler';
import { CreatePageHandler } from './application/commands/page/create-page/create-page.handler';
import { DeletePageHandler } from './application/commands/page/delete-page/delete-page.handler';
import { PermanentlyDeletePageHandler } from './application/commands/page/permanently-delete-page/permanently-delete-page.handler';
import { RestorePageHandler } from './application/commands/page/restore-page/restore-page.handler';
import { UpdatePageHandler } from './application/commands/page/update-page/update-page.handler';
import { SetPageLockHandler } from './application/commands/page/set-page-lock/set-page-lock.handler';
import { ApplyPagePresetHandler } from './application/commands/page/apply-page-preset/apply-page-preset.handler';
import { ImportMarkdownPageHandler } from './application/commands/page/import-markdown-page/import-markdown-page.handler';
import { ImportCsvPageHandler } from './application/commands/page/import-csv-page/import-csv-page.handler';
import { ListPagePresetsHandler } from './application/queries/page/list-page-presets/list-page-presets.handler';

import { FindDeletedPageBlocksHandler } from './application/queries/page-block/find-deleted-page-blocks/find-deleted-page-blocks.handler';
import { FindPageBlockByIdHandler } from './application/queries/page-block/find-page-block-by-id/find-page-block-by-id.handler';
import { FindPageBlockByPageHandler } from './application/queries/page-block/find-page-block-by-page/find-page-block-by-page.handler';
import { FindPageBlockByRowHandler } from './application/queries/page-block/find-page-block-by-row/find-page-block-by-row.handler';
import { FindDeletedPagesHandler } from './application/queries/page/find-deleted-pages/find-deleted-pages.handler';
import { FindPageByIdHandler } from './application/queries/page/find-page-by-id/find-page-by-id.handler';
import { FindPageByWorkspaceHandler } from './application/queries/page/find-page-by-workspace/find-page-by-workspace.handler';
import { FindDatabasesByWorkspaceHandler } from './application/queries/page-database/find-databases-by-workspace/find-databases-by-workspace.handler';
import { PermanentlyDeletePageDatabaseHandler } from './application/commands/page-database/permanently-delete-page-database/permanently-delete-page-database.handler';
import { RestorePageDatabaseHandler } from './application/commands/page-database/restore-page-database/restore-page-database.handler';
import { ResolveBookmarkMetadataHandler } from './application/queries/resolve-bookmark-metadata/resolve-bookmark-metadata.handler';

import { ContentPageProvisioningService } from './application/services/content-page-provisioning.service';
import { ActivityPageActivityRecorder } from './infrastructure/activity/page-activity.recorder';
import { ActivityModule } from '../activity/activity.module';
import { ContentPageSnapshotReaderService } from './application/services/content-page-snapshot-reader.service';
import { PageBlockColumnCleanupService } from './application/services/page-block-column-cleanup.service';
import { PageBlockFormService } from './application/services/page-block-form.service';
import { PageBlockMentionService } from './application/services/page-block-mention.service';
import { SubmitFormResponseHandler } from './application/commands/form/submit-form-response/submit-form-response.handler';
import { GetFormStructureHandler } from './application/queries/form/get-form-structure/get-form-structure.handler';
import { GetFormAnswerKeysHandler } from './application/queries/form/get-form-answer-keys/get-form-answer-keys.handler';
import { GetMyQuizAttemptsHandler } from './application/queries/form/get-my-quiz-attempts/get-my-quiz-attempts.handler';
import { SetFormAnswerKeyHandler } from './application/commands/form/set-form-answer-key/set-form-answer-key.handler';
import { FormController } from './presentation/http/controllers/form.controller';
import { PageBlockOrderingService } from './application/services/page-block-ordering.service';
import { PageBlockRowScopeService } from './application/services/page-block-row-scope.service';
import { PagePublicationTreeService } from './application/services/page-publication-tree.service';
import { PublicSubdomainAllocatorService } from './application/services/public-subdomain-allocator.service';
import { PublicationHierarchySynchronizerService } from './application/services/publication-hierarchy-synchronizer.service';
import { PageEditRequestNotifier } from './application/services/page-edit-request-notifier.service';
import { PublicationAvailabilityService } from './application/services/publication-availability.service';
import { ListPagePublicationsHandler } from './application/queries/page-publication/list-page-publications/list-page-publications.handler';

import { CONTENT_TYPES } from './content.types';

import { HtmlBookmarkMetadataFetcherAdapter } from './infrastructure/metadata/html-bookmark-metadata-fetcher.adapter';

import { PageBlockOrmEntity } from './infrastructure/persistence/typeorm/entities/page-block.orm-entity';
import { PagePublicationOrmEntity } from './infrastructure/persistence/typeorm/entities/page-publication.orm-entity';
import { PageOrmEntity } from './infrastructure/persistence/typeorm/entities/page.orm-entity';
import { PublishedSiteOrmEntity } from './infrastructure/persistence/typeorm/entities/published-site.orm-entity';

import { TypeOrmPageBlockRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page-block.repository';
import { TypeOrmPagePublicationRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page-publication.repository';
import { TypeOrmPageRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page.repository';
import { TypeOrmPublishedSiteRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-published-site.repository';
import { TypeOrmPublicSiteNavigationReader } from './infrastructure/persistence/typeorm/readers/typeorm-public-site-navigation.reader';
import { TypeOrmSiteThemeImageReader } from './infrastructure/persistence/typeorm/readers/typeorm-site-theme-image.reader';
import { PublishedSiteThemeService } from './application/services/published-site-theme.service';
import { TypeOrmPageSearchReader } from './infrastructure/persistence/typeorm/readers/typeorm-page-search.reader';
import { SearchPagesHandler } from './application/queries/page/search-pages/search-pages.handler';
import { ListDatabaseMentionTitlesHandler } from './application/queries/page-database/list-database-mention-titles/list-database-mention-titles.handler';
import { ListPageMentionTitlesHandler } from './application/queries/page/list-page-mention-titles/list-page-mention-titles.handler';

import { CreatePageEditRequestHandler } from './application/commands/page-edit-request/create-page-edit-request/create-page-edit-request.handler';

import { PageShareLinkTokenService } from '../../shared/security/page-share-link-token.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { MentionsModule } from '../mentions/mentions.module';
import { ApprovePageAccessRequestHandler } from './application/commands/page-access-request/approve-page-access-request/approve-page-access-request.handler';
import { CreatePageAccessRequestHandler } from './application/commands/page-access-request/create-page-access-request/create-page-access-request.handler';
import { RejectPageAccessRequestHandler } from './application/commands/page-access-request/reject-page-access-request/reject-page-access-request.handler';
import { ApprovePageEditRequestHandler } from './application/commands/page-edit-request/approve-page-edit-request/approve-page-edit-request.handler';
import { RejectPageEditRequestHandler } from './application/commands/page-edit-request/reject-page-edit-request/reject-page-edit-request.handler';
import { AddPageFavoriteHandler } from './application/commands/page-favorite/add-page-favorite/add-page-favorite.handler';
import { RemovePageFavoriteHandler } from './application/commands/page-favorite/remove-page-favorite/remove-page-favorite.handler';
import { PublishSiteHandler } from './application/commands/page-publication/publish-site/publish-site.handler';
import { PublishPageToSiteHandler } from './application/commands/page-publication/publish-page-to-site/publish-page-to-site.handler';
import { ListSitePublicationsHandler } from './application/queries/page-publication/list-site-publications/list-site-publications.handler';
import { PublishedSitesController } from './presentation/http/controllers/published-sites.controller';
import { WorkspacePublishedSitesController } from './presentation/http/controllers/workspace-published-sites.controller';
import { ListWorkspacePublishedSitesHandler } from './application/queries/page-publication/list-workspace-published-sites/list-workspace-published-sites.handler';
import { RepublishSiteHandler } from './application/commands/page-publication/republish-site/republish-site.handler';
import { UnpublishSiteHandler } from './application/commands/page-publication/unpublish-site/unpublish-site.handler';
import { UpdatePagePublicationSettingsHandler } from './application/commands/page-publication/update-page-publication-settings/update-page-publication-settings.handler';
import { UpdatePageVisibilityHandler } from './application/commands/page-publication/update-page-visibility.handler';
import { UpdatePageShareSettingHandler } from './application/commands/page-share-setting/update-page-share-setting/update-page-share-setting.handler';
import { AcceptPageShareLinkHandler } from './application/commands/page-share/accept-page-share-link/accept-page-share-link.handler';
import { CreatePageShareLinkHandler } from './application/commands/page-share/create-page-share-link/create-page-share-link.handler';
import { RejectPageShareLinkHandler } from './application/commands/page-share/reject-page-share-link/reject-page-share-link.handler';
import { RemovePageShareHandler } from './application/commands/page-share/remove-page-share/remove-page-share.handler';
import { SharePageHandler } from './application/commands/page-share/share-page/share-page.handler';
import { UpdatePageShareHandler } from './application/commands/page-share/update-page-share/update-page-share.handler';
import { DuplicatePageHandler } from './application/commands/page/duplicate-page/duplicate-page.handler';
import { MovePageHandler } from './application/commands/page/move-page/move-page.handler';
import { GetMyPageAccessRequestHandler } from './application/queries/page-access-request/get-my-page-access-request/get-my-page-access-request.handler';
import { GetPageAccessRequestsHandler } from './application/queries/page-access-request/get-page-access-requests/get-page-access-requests.handler';
import { GetPageAccessHandler } from './application/queries/page-access/get-page-access/get-page-access.handler';
import { GetMyPageEditRequestsHandler } from './application/queries/page-edit-request/get-my-page-edit-requests/get-my-page-edit-requests.handler';
import { GetPageEditRequestsHandler } from './application/queries/page-edit-request/get-page-edit-requests/get-page-edit-requests.handler';
import { ListPageFavoritesHandler } from './application/queries/page-favorite/list-page-favorites/list-page-favorites.handler';
import { ListRecentPageVisitsHandler } from './application/queries/page-visit/list-recent-page-visits/list-recent-page-visits.handler';
import { RecordPageVisitHandler } from './application/commands/page-visit/record-page-visit/record-page-visit.handler';
import { GetPagePublicationHandler } from './application/queries/page-publication/get-page-publication/get-page-publication.handler';
import { GetPublicPageHandler } from './application/queries/page-publication/get-public-page/get-public-page.handler';
import { GetPublicSiteNavigationHandler } from './application/queries/page-publication/get-public-site-navigation/get-public-site-navigation.handler';
import { GetPageShareSettingHandler } from './application/queries/page-share-setting/get-page-share-setting/get-page-share-setting.handler';
import { GetPageSharesHandler } from './application/queries/page-share/get-page-shares/get-page-shares.handler';
import { GetPagesSharedWithMeHandler } from './application/queries/page-share/get-pages-shared-with-me/get-pages-shared-with-me.handler';
import { ResolvePageShareLinkHandler } from './application/queries/page-share/resolve-page-share-link/resolve-page-share-link.handler';
import { SearchPageShareCandidatesHandler } from './application/queries/page-share/search-page-share-candidates/search-page-share-candidates.handler';
import { FormAnswerKeyOrmEntity } from './infrastructure/persistence/typeorm/entities/form-answer-key.orm-entity';
import { FormQuizAttemptOrmEntity } from './infrastructure/persistence/typeorm/entities/form-quiz-attempt.orm-entity';
import { PageAccessRequestOrmEntity } from './infrastructure/persistence/typeorm/entities/page-access-request.orm-entity';
import { PageEditRequestOrmEntity } from './infrastructure/persistence/typeorm/entities/page-edit-request.orm-entity';
import { PageFavoriteOrmEntity } from './infrastructure/persistence/typeorm/entities/page-favorite.orm-entity';
import { PageVisitOrmEntity } from './infrastructure/persistence/typeorm/entities/page-visit.orm-entity';
import { PageShareLinkOrmEntity } from './infrastructure/persistence/typeorm/entities/page-share-link.orm-entity';
import { PageShareSettingOrmEntity } from './infrastructure/persistence/typeorm/entities/page-share-setting.orm-entity';
import { PageShareOrmEntity } from './infrastructure/persistence/typeorm/entities/page-share.orm-entity';
import { TypeOrmFormAnswerKeyRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-form-answer-key.repository';
import { TypeOrmFormQuizAttemptRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-form-quiz-attempt.repository';
import { TypeOrmPageAccessRequestRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page-access-request.repository';
import { TypeOrmPageEditRequestRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page-edit-request.repository';
import { TypeOrmPageFavoriteRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page-favorite.repository';
import { TypeOrmPageVisitRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page-visit.repository';
import { TypeOrmPageShareLinkRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page-share-link.repository';
import { TypeOrmPageShareSettingRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page-share-setting.repository';
import { TypeOrmPageShareRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page-share.repository';
import { PageAccessRequestController } from './presentation/http/controllers/page-access-request.controller';
import { PageBlockController } from './presentation/http/controllers/page-block.controller';
import { PageEditRequestController } from './presentation/http/controllers/page-edit-request.controller';
import { PageFavoriteController } from './presentation/http/controllers/page-favorite.controller';
import { PageVisitController } from './presentation/http/controllers/page-visit.controller';
import { PagePublicationController } from './presentation/http/controllers/page-publication.controller';
import { PageShareSettingsController } from './presentation/http/controllers/page-share-settings.controller';
import { PageShareController } from './presentation/http/controllers/page-share.controller';
import { PageController } from './presentation/http/controllers/page.controller';
import { PublicPageController } from './presentation/http/controllers/public-page.controller';

const repositories = [
  {
    provide: CONTENT_TYPES.repositories.PageRepository,
    useClass: TypeOrmPageRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.PageBlockRepository,
    useClass: TypeOrmPageBlockRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.PageFavoriteRepository,
    useClass: TypeOrmPageFavoriteRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.PageVisitRepository,
    useClass: TypeOrmPageVisitRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.PageShareRepository,
    useClass: TypeOrmPageShareRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.PageShareLinkRepository,
    useClass: TypeOrmPageShareLinkRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.PageEditRequestRepository,
    useClass: TypeOrmPageEditRequestRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.PageShareSettingRepository,

    useClass: TypeOrmPageShareSettingRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.PageAccessRequestRepository,

    useClass: TypeOrmPageAccessRequestRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.PublishedSiteRepository,
    useClass: TypeOrmPublishedSiteRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.PagePublicationRepository,
    useClass: TypeOrmPagePublicationRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.FormAnswerKeyRepository,
    useClass: TypeOrmFormAnswerKeyRepository,
  },
  {
    provide: CONTENT_TYPES.repositories.FormQuizAttemptRepository,
    useClass: TypeOrmFormQuizAttemptRepository,
  },
];

const pageHandlers = [
  {
    provide: CONTENT_TYPES.applications.CreatePageHandler,
    useClass: CreatePageHandler,
  },
  {
    provide: CONTENT_TYPES.applications.UpdatePageHandler,
    useClass: UpdatePageHandler,
  },
  {
    provide: CONTENT_TYPES.applications.SetPageLockHandler,
    useClass: SetPageLockHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ApplyPagePresetHandler,
    useClass: ApplyPagePresetHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ImportMarkdownPageHandler,
    useClass: ImportMarkdownPageHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ImportCsvPageHandler,
    useClass: ImportCsvPageHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ListPagePresetsHandler,
    useClass: ListPagePresetsHandler,
  },
  {
    provide: CONTENT_TYPES.applications.DeletePageHandler,
    useClass: DeletePageHandler,
  },
  {
    provide: CONTENT_TYPES.applications.RestorePageHandler,
    useClass: RestorePageHandler,
  },
  {
    provide: CONTENT_TYPES.applications.PermanentlyDeletePageHandler,
    useClass: PermanentlyDeletePageHandler,
  },
  {
    provide: CONTENT_TYPES.applications.FindPageByWorkspaceHandler,
    useClass: FindPageByWorkspaceHandler,
  },
  {
    provide: CONTENT_TYPES.applications.FindDatabasesByWorkspaceHandler,
    useClass: FindDatabasesByWorkspaceHandler,
  },
  {
    provide: CONTENT_TYPES.applications.RestorePageDatabaseHandler,
    useClass: RestorePageDatabaseHandler,
  },
  {
    provide: CONTENT_TYPES.applications.PermanentlyDeletePageDatabaseHandler,
    useClass: PermanentlyDeletePageDatabaseHandler,
  },
  {
    provide: CONTENT_TYPES.applications.FindDeletedPagesHandler,
    useClass: FindDeletedPagesHandler,
  },
  {
    provide: CONTENT_TYPES.applications.FindPageByIdHandler,
    useClass: FindPageByIdHandler,
  },
  {
    provide: CONTENT_TYPES.applications.MovePageHandler,
    useClass: MovePageHandler,
  },
  {
    provide: CONTENT_TYPES.applications.DuplicatePageHandler,
    useClass: DuplicatePageHandler,
  },

  {
    provide: CONTENT_TYPES.applications.GetPageAccessHandler,
    useClass: GetPageAccessHandler,
  },
];

const pageBlockHandlers = [
  {
    provide: CONTENT_TYPES.applications.CreatePageBlockHandler,
    useClass: CreatePageBlockHandler,
  },
  {
    provide: CONTENT_TYPES.applications.AddDatabaseViewToBlockHandler,
    useClass: AddDatabaseViewToBlockHandler,
  },
  {
    provide: CONTENT_TYPES.applications.UpdatePageBlockHandler,
    useClass: UpdatePageBlockHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ReorderPageBlockHandler,
    useClass: ReorderPageBlockHandler,
  },
  {
    provide: CONTENT_TYPES.applications.MovePageBlockHandler,
    useClass: MovePageBlockHandler,
  },
  {
    provide: CONTENT_TYPES.applications.DeletePageBlockHandler,
    useClass: DeletePageBlockHandler,
  },
  {
    provide: CONTENT_TYPES.applications.RestorePageBlockHandler,
    useClass: RestorePageBlockHandler,
  },
  {
    provide: CONTENT_TYPES.applications.DuplicatePageBlockHandler,
    useClass: DuplicatePageBlockHandler,
  },
  {
    provide: CONTENT_TYPES.applications.CreatePageBlockColumnsHandler,
    useClass: CreatePageBlockColumnsHandler,
  },
  {
    provide: CONTENT_TYPES.applications.FindPageBlockByPageHandler,
    useClass: FindPageBlockByPageHandler,
  },
  {
    provide: CONTENT_TYPES.applications.FindPageBlockByRowHandler,
    useClass: FindPageBlockByRowHandler,
  },
  {
    provide: CONTENT_TYPES.applications.FindPageBlockByIdHandler,
    useClass: FindPageBlockByIdHandler,
  },
  {
    provide: CONTENT_TYPES.applications.FindDeletedPageBlocksHandler,
    useClass: FindDeletedPageBlocksHandler,
  },
];

const pageFavoriteHandlers = [
  {
    provide: CONTENT_TYPES.applications.AddPageFavoriteHandler,
    useClass: AddPageFavoriteHandler,
  },
  {
    provide: CONTENT_TYPES.applications.RemovePageFavoriteHandler,
    useClass: RemovePageFavoriteHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ListPageFavoritesHandler,
    useClass: ListPageFavoritesHandler,
  },
  {
    provide: CONTENT_TYPES.applications.RecordPageVisitHandler,
    useClass: RecordPageVisitHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ListRecentPageVisitsHandler,
    useClass: ListRecentPageVisitsHandler,
  },
];

const pageShareHandlers = [
  {
    provide: CONTENT_TYPES.applications.CreatePageShareLinkHandler,
    useClass: CreatePageShareLinkHandler,
  },
  {
    provide: CONTENT_TYPES.applications.AcceptPageShareLinkHandler,
    useClass: AcceptPageShareLinkHandler,
  },
  {
    provide: CONTENT_TYPES.applications.GetPagesSharedWithMeHandler,
    useClass: GetPagesSharedWithMeHandler,
  },
  {
    provide: CONTENT_TYPES.applications.GetPageSharesHandler,
    useClass: GetPageSharesHandler,
  },
  {
    provide: CONTENT_TYPES.applications.UpdatePageShareHandler,
    useClass: UpdatePageShareHandler,
  },
  {
    provide: CONTENT_TYPES.applications.RemovePageShareHandler,
    useClass: RemovePageShareHandler,
  },
  {
    provide: CONTENT_TYPES.applications.SharePageHandler,
    useClass: SharePageHandler,
  },
  {
    provide: CONTENT_TYPES.applications.SearchPageShareCandidatesHandler,
    useClass: SearchPageShareCandidatesHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ResolvePageShareLinkHandler,
    useClass: ResolvePageShareLinkHandler,
  },
  {
    provide: CONTENT_TYPES.applications.RejectPageShareLinkHandler,
    useClass: RejectPageShareLinkHandler,
  },
];

const pageEditRequestHandlers = [
  {
    provide: CONTENT_TYPES.applications.CreatePageEditRequestHandler,
    useClass: CreatePageEditRequestHandler,
  },
  {
    provide: CONTENT_TYPES.applications.GetPageEditRequestsHandler,
    useClass: GetPageEditRequestsHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ApprovePageEditRequestHandler,
    useClass: ApprovePageEditRequestHandler,
  },
  {
    provide: CONTENT_TYPES.applications.RejectPageEditRequestHandler,
    useClass: RejectPageEditRequestHandler,
  },
  {
    provide: CONTENT_TYPES.applications.GetMyPageEditRequestsHandler,
    useClass: GetMyPageEditRequestsHandler,
  },
];

const pageShareSettingsHandlers = [
  {
    provide: CONTENT_TYPES.applications.GetPageShareSettingHandler,
    useClass: GetPageShareSettingHandler,
  },
  {
    provide: CONTENT_TYPES.applications.UpdatePageShareSettingHandler,

    useClass: UpdatePageShareSettingHandler,
  },
];

const pageAccessRequestHandler = [
  {
    provide: CONTENT_TYPES.applications.CreatePageAccessRequestHandler,
    useClass: CreatePageAccessRequestHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ApprovePageAccessRequestHandler,
    useClass: ApprovePageAccessRequestHandler,
  },
  {
    provide: CONTENT_TYPES.applications.RejectPageAccessRequestHandler,
    useClass: RejectPageAccessRequestHandler,
  },
  {
    provide: CONTENT_TYPES.applications.GetPageAccessRequestsHandler,
    useClass: GetPageAccessRequestsHandler,
  },
  {
    provide: CONTENT_TYPES.applications.GetMyPageAccessRequestHandler,
    useClass: GetMyPageAccessRequestHandler,
  },
];

const publishSitePageHandler = [
  {
    provide: CONTENT_TYPES.applications.PublishSiteHandler,
    useClass: PublishSiteHandler,
  },
  {
    provide: CONTENT_TYPES.applications.GetPagePublicationHandler,
    useClass: GetPagePublicationHandler,
  },
  {
    provide: CONTENT_TYPES.applications.UnpublishSiteHandler,
    useClass: UnpublishSiteHandler,
  },
  {
    provide: CONTENT_TYPES.applications.RepublishSiteHandler,
    useClass: RepublishSiteHandler,
  },
  {
    provide: CONTENT_TYPES.applications.GetPublicPageHandler,
    useClass: GetPublicPageHandler,
  },
];
const bookmarkHandlers = [ResolveBookmarkMetadataHandler];

const applicationServices = [
  PublicationAvailabilityService,
  PublishedSiteThemeService,
  PagePublicationTreeService,
  PublicSubdomainAllocatorService,
  PublicationHierarchySynchronizerService,
  PageBlockOrderingService,
  PageBlockColumnCleanupService,
  PageBlockFormService,
  PageBlockMentionService,
  PageBlockRowScopeService,
  PageShareLinkTokenService,
  PageEditRequestNotifier,
];

const ports = [
  {
    provide: CONTENT_TYPES.ports.PageActivityRecorder,
    useClass: ActivityPageActivityRecorder,
  },
  {
    provide: CONTENT_TYPES.ports.PageProvisioning,
    useClass: ContentPageProvisioningService,
  },
  {
    provide: CONTENT_TYPES.ports.PageSnapshotReader,
    useClass: ContentPageSnapshotReaderService,
  },
  {
    provide: CONTENT_TYPES.ports.PublicSiteNavigationReader,
    useClass: TypeOrmPublicSiteNavigationReader,
  },
  {
    provide: CONTENT_TYPES.ports.SiteThemeImageReader,
    useClass: TypeOrmSiteThemeImageReader,
  },
  {
    provide: CONTENT_TYPES.ports.PageSearchReader,
    useClass: TypeOrmPageSearchReader,
  },
  {
    provide: CONTENT_TYPES.applications.SearchPagesHandler,
    useClass: SearchPagesHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ListPageMentionTitlesHandler,
    useClass: ListPageMentionTitlesHandler,
  },
  {
    provide: CONTENT_TYPES.applications.ListDatabaseMentionTitlesHandler,
    useClass: ListDatabaseMentionTitlesHandler,
  },
  {
    provide: CONTENT_TYPES.bookmarkMetadataFetcher,
    useClass: HtmlBookmarkMetadataFetcherAdapter,
  },
];

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PageOrmEntity,
      PageBlockOrmEntity,
      PageFavoriteOrmEntity,
      PageVisitOrmEntity,
      PageShareOrmEntity,
      PageShareLinkOrmEntity,
      PageEditRequestOrmEntity,
      PageShareSettingOrmEntity,
      PageAccessRequestOrmEntity,
      PublishedSiteOrmEntity,
      PagePublicationOrmEntity,
      FormAnswerKeyOrmEntity,
      FormQuizAttemptOrmEntity,
    ]),
    DatabaseModule,
    BusinessDatabaseModule,
    PermissionModule,
    NotificationsModule,
    MentionsModule,
    forwardRef(() => WorkspaceModule),
    forwardRef(() => ActivityModule),
    BillingModule,
  ],

  controllers: [
    PageFavoriteController,
    PageVisitController,
    PageController,
    PageBlockController,
    PageShareController,
    PageEditRequestController,
    PageShareSettingsController,
    PageAccessRequestController,
    PagePublicationController,
    PublishedSitesController,
    WorkspacePublishedSitesController,
    PublicPageController,
    FormController,
  ],

  providers: [
    SubmitFormResponseHandler,
    GetFormStructureHandler,
    GetFormAnswerKeysHandler,
    SetFormAnswerKeyHandler,
    GetMyQuizAttemptsHandler,
    ListPagePublicationsHandler,
    UpdatePagePublicationSettingsHandler,
    UpdatePageVisibilityHandler,
    ListWorkspacePublishedSitesHandler,
    PublishPageToSiteHandler,
    ListSitePublicationsHandler,
    {
      provide: CONTENT_TYPES.applications.GetPublicSiteNavigationHandler,
      useClass: GetPublicSiteNavigationHandler,
    },
    ...repositories,
    ...pageHandlers,
    ...pageBlockHandlers,
    ...pageFavoriteHandlers,
    ...pageEditRequestHandlers,
    ...pageShareHandlers,
    ...pageShareSettingsHandlers,
    ...pageAccessRequestHandler,
    ...publishSitePageHandler,
    ...bookmarkHandlers,
    ...applicationServices,
    ...ports,
  ],

  exports: [
    CONTENT_TYPES.ports.PageActivityRecorder,
    CONTENT_TYPES.ports.PageProvisioning,
    CONTENT_TYPES.ports.PageSnapshotReader,
    CONTENT_TYPES.repositories.PageRepository,
    CONTENT_TYPES.repositories.PageBlockRepository,
    CONTENT_TYPES.repositories.PublishedSiteRepository,
    CONTENT_TYPES.repositories.PagePublicationRepository,
    PublicationAvailabilityService,

    CONTENT_TYPES.applications.CreatePageHandler,
    CONTENT_TYPES.applications.CreatePageBlockHandler,
    // AI "tích to-do" drafts update the checkbox of an existing block.
    CONTENT_TYPES.applications.UpdatePageBlockHandler,
    // AI "xoá block" drafts soft-delete existing blocks.
    CONTENT_TYPES.applications.DeletePageBlockHandler,
    CONTENT_TYPES.applications.AddDatabaseViewToBlockHandler,

    CONTENT_TYPES.applications.FindPageByIdHandler,
    CONTENT_TYPES.applications.FindPageBlockByPageHandler,
    CONTENT_TYPES.applications.SearchPagesHandler,
  ],
})
export class ContentModule {}
