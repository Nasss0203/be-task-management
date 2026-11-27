import 'reflect-metadata';
import { Activity } from 'src/modules/activity/infrastructure/persistence/typeorm/entities/activity.orm-entity';
import { AdminActionOrmEntity } from 'src/modules/admin/infrastructure/persistence/typeorm/entities/admin-action.orm-entity';
import { AiAskEventOrmEntity } from 'src/modules/ai_assistant/infrastructure/persistence/typeorm/entities/ai-ask-event.orm-entity';
import { AiConversationOrmEntity } from 'src/modules/ai_assistant/infrastructure/persistence/typeorm/entities/ai-conversation.orm-entity';
import { AiGenerationOrmEntity } from 'src/modules/ai_assistant/infrastructure/persistence/typeorm/entities/ai-generation.orm-entity';
import { AiMessageOrmEntity } from 'src/modules/ai_assistant/infrastructure/persistence/typeorm/entities/ai-message.orm-entity';
import { AiToolCallOrmEntity } from 'src/modules/ai_assistant/infrastructure/persistence/typeorm/entities/ai-tool-call.orm-entity';
import { AiUsageOrmEntity } from 'src/modules/ai_assistant/infrastructure/persistence/typeorm/entities/ai-usage.orm-entity';
import { PageEmbeddingOrmEntity } from 'src/modules/ai_assistant/infrastructure/persistence/typeorm/entities/page-embedding.orm-entity';
import { PageIndexStateOrmEntity } from 'src/modules/ai_assistant/infrastructure/persistence/typeorm/entities/page-index-state.orm-entity';
import { AttachmentOrmEntity } from 'src/modules/attachment/infrastructure/persistence/typeorm/entities/attachment.orm-entity';
import { BillingFeatureOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/billing-feature.orm-entity';
import { BillingPlanFeatureOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/billing-plan-feature.orm-entity';
import { BillingPlanPriceOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/billing-plan-price.orm-entity';
import { BillingPlanOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/billing-plan.orm-entity';
import { BillingUsageOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/billing-usage.orm-entity';
import { BillingWebhookEventOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/billing-webhook-event.orm-entity';
import { PaymentOrderOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/payment-order.orm-entity';
import { PaymentTransactionOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/payment-transaction.orm-entity';
import { WorkspaceLimitRequestOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/workspace-limit-request.orm-entity';
import { WorkspaceSubscriptionOrmEntity } from 'src/modules/billing/infrastructure/persistence/typeorm/entities/workspace-subscription.orm-entity';
import { GoogleCalendarConnectionOrmEntity } from 'src/modules/calendar-sync/infrastructure/persistence/typeorm/entities/google-calendar-connection.orm-entity';
import { GoogleCalendarSyncOrmEntity } from 'src/modules/calendar-sync/infrastructure/persistence/typeorm/entities/google-calendar-sync.orm-entity';
import { CommentOrmEntity } from 'src/modules/comments/infrastructure/persistence/typeorm/entities/comment.orm-entity';
import { FormAnswerKeyOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/form-answer-key.orm-entity';
import { FormQuizAttemptOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/form-quiz-attempt.orm-entity';
import { PageAccessRequestOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-access-request.orm-entity';
import { PageBlockOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-block.orm-entity';
import { PageEditRequestOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-edit-request.orm-entity';
import { PageFavoriteOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-favorite.orm-entity';
import { PagePublicationOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-publication.orm-entity';
import { PageShareLinkOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-share-link.orm-entity';
import { PageShareSettingOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-share-setting.orm-entity';
import { PageShareOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-share.orm-entity';
import { PageVisitOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-visit.orm-entity';
import { PageOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page.orm-entity';
import { PublishedSiteOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/published-site.orm-entity';
import { CalendarFeedOrmEntity } from 'src/modules/database/infrastructure/persistence/typeorm/entities/calendar-feed.orm-entity';
import { DatabasePropertyOrmEntity } from 'src/modules/database/infrastructure/persistence/typeorm/entities/database-property.orm-entity';
import { DatabaseRowOrmEntity } from 'src/modules/database/infrastructure/persistence/typeorm/entities/database-row.orm-entity';
import { DatabaseViewPropertyOrmEntity } from 'src/modules/database/infrastructure/persistence/typeorm/entities/database-view-property.orm-entity';
import { DatabaseViewOrmEntity } from 'src/modules/database/infrastructure/persistence/typeorm/entities/database-view.orm-entity';
import { DatabaseOrmEntity } from 'src/modules/database/infrastructure/persistence/typeorm/entities/database.orm-entity';
import { PropertyOptionOrmEntity } from 'src/modules/database/infrastructure/persistence/typeorm/entities/property-option.orm-entity';
import { RowValueOrmEntity } from 'src/modules/database/infrastructure/persistence/typeorm/entities/row-value.orm-entity';
import { LoginAttemptOrmEntity } from 'src/modules/identity/infrastructure/persistence/typeorm/entities/login-attempt.orm-entity';
import { RefreshToken } from 'src/modules/identity/infrastructure/persistence/typeorm/entities/refresh-token.orm-entity';
import { UserAuthIdentityOrmEntity } from 'src/modules/identity/infrastructure/persistence/typeorm/entities/user-auth-identity.orm-entity';
import { UserProfile } from 'src/modules/identity/infrastructure/persistence/typeorm/entities/user-profile.orm-entity';
import { User } from 'src/modules/identity/infrastructure/persistence/typeorm/entities/user.orm-entity';
import { CreatorProfileOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/creator-profile.orm-entity';
import { MarketplaceCommissionRateOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/marketplace-commission-rate.orm-entity';
import { MarketplaceWebhookEventOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/marketplace-webhook-event.orm-entity';
import { TemplateAnalyticsEventOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-analytics-event.orm-entity';
import { TemplateCategoryOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-category.orm-entity';
import { TemplateEntitlementOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-entitlement.orm-entity';
import { TemplateLikeOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-like.orm-entity';
import { TemplateListingCategoryOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-listing-category.orm-entity';
import { TemplateListingTagOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-listing-tag.orm-entity';
import { TemplateListingOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-listing.orm-entity';
import { TemplateMarketplaceReleaseOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-marketplace-release.orm-entity';
import { TemplatePurchaseOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-purchase.orm-entity';
import { TemplateReviewOrmEntity } from 'src/modules/marketplace/infrastructure/persistence/typeorm/entities/template-review.orm-entity';
import { MentionOrmEntity } from 'src/modules/mentions/infrastructure/persistence/typeorm/entities/mention.orm-entity';
import { Notification } from 'src/modules/notifications/infrastructure/persistence/typeorm/entities/notification.orm-entity';
import { Permission } from 'src/modules/permission/infrastructure/persistence/typeorm/entities/legacy-permission.orm-entity';
import { SlackConnectionOrmEntity } from 'src/modules/slack-integration/infrastructure/persistence/typeorm/entities/slack-connection.orm-entity';
import { SlackDeliveryOrmEntity } from 'src/modules/slack-integration/infrastructure/persistence/typeorm/entities/slack-delivery.orm-entity';
import { TeamspaceInvitationOrmEntity } from 'src/modules/teamspace/infrastructure/persistence/typeorm/entities/teamspace-invitation.orm-entity';
import { TeamspaceInviteLinkOrmEntity } from 'src/modules/teamspace/infrastructure/persistence/typeorm/entities/teamspace-invite-link.orm-entity';
import { TeamspaceMemberOrmEntity } from 'src/modules/teamspace/infrastructure/persistence/typeorm/entities/teamspace-member.orm-entity';
import { TeamspaceOrmEntity } from 'src/modules/teamspace/infrastructure/persistence/typeorm/entities/teamspace.orm-entity';
import { PageTemplateBlockOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/page-template-block.orm-entity';
import { PageTemplateDatabasePropertyOptionOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/page-template-database-property-option.orm-entity';
import { PageTemplateDatabasePropertyOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/page-template-database-property.orm-entity';
import { PageTemplateDatabaseRowValueOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/page-template-database-row-value.orm-entity';
import { PageTemplateDatabaseRowOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/page-template-database-row.orm-entity';
import { PageTemplateDatabaseViewPropertyOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/page-template-database-view-property.orm-entity';
import { PageTemplateDatabaseViewOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/page-template-database-view.orm-entity';
import { PageTemplateDatabaseOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/page-template-database.orm-entity';
import { PageTemplateVersionOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/page-template-version.orm-entity';
import { PageTemplateOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/page-template.orm-entity';
import { TemplateVersionAssetOrmEntity } from 'src/modules/template/infrastructure/persistence/typeorm/entities/template-version-asset.orm-entity';
import { WorkspaceInviteOrmEntity } from 'src/modules/workspace/infrastructure/persistence/typeorm/entities/workspace-invite.orm-entity';
import { WorkspaceMemberOrmEntity } from 'src/modules/workspace/infrastructure/persistence/typeorm/entities/workspace-member.orm-entity';
import { WorkspaceOrmEntity } from 'src/modules/workspace/infrastructure/persistence/typeorm/entities/workspace.orm-entity';
import { OutboxDeliveryOrmEntity } from 'src/shared/infrastructure/outbox/outbox-delivery.orm-entity';

export const DATABASE_ENTITIES = [
  User,
  WorkspaceOrmEntity,
  Permission,
  UserProfile,
  RefreshToken,
  LoginAttemptOrmEntity,
  UserAuthIdentityOrmEntity,
  WorkspaceMemberOrmEntity,
  PageOrmEntity,
  PageBlockOrmEntity,
  WorkspaceInviteOrmEntity,
  AttachmentOrmEntity,
  Activity,
  MentionOrmEntity,
  Notification,
  // V2
  DatabasePropertyOrmEntity,
  DatabaseOrmEntity,
  PropertyOptionOrmEntity,
  DatabaseRowOrmEntity,
  RowValueOrmEntity,
  DatabaseViewOrmEntity,
  DatabaseViewPropertyOrmEntity,
  TeamspaceOrmEntity,
  TeamspaceMemberOrmEntity,
  TeamspaceInvitationOrmEntity,
  TeamspaceInviteLinkOrmEntity,
  OutboxDeliveryOrmEntity,
  PageFavoriteOrmEntity,
  // Billing
  BillingFeatureOrmEntity,
  BillingPlanFeatureOrmEntity,
  BillingPlanPriceOrmEntity,
  BillingPlanOrmEntity,
  BillingUsageOrmEntity,
  BillingWebhookEventOrmEntity,
  PaymentOrderOrmEntity,
  PaymentTransactionOrmEntity,
  WorkspaceSubscriptionOrmEntity,
  WorkspaceLimitRequestOrmEntity,
  // Page
  PageShareOrmEntity,
  PageShareLinkOrmEntity,
  PageEditRequestOrmEntity,
  PageShareSettingOrmEntity,
  PageAccessRequestOrmEntity,
  PublishedSiteOrmEntity,
  PagePublicationOrmEntity,
  // AI assistant
  AiConversationOrmEntity,
  AiMessageOrmEntity,
  AiGenerationOrmEntity,
  AiUsageOrmEntity,
  AiToolCallOrmEntity,
  //Page templates
  PageTemplateOrmEntity,
  PageTemplateVersionOrmEntity,
  PageTemplateBlockOrmEntity,
  PageTemplateDatabaseOrmEntity,
  PageTemplateDatabasePropertyOrmEntity,
  PageTemplateDatabasePropertyOptionOrmEntity,
  PageTemplateDatabaseRowOrmEntity,
  PageTemplateDatabaseRowValueOrmEntity,
  PageTemplateDatabaseViewOrmEntity,
  PageTemplateDatabaseViewPropertyOrmEntity,
  TemplateVersionAssetOrmEntity,
  TemplateListingOrmEntity,
  TemplateMarketplaceReleaseOrmEntity,
  TemplateCategoryOrmEntity,
  TemplateListingCategoryOrmEntity,
  TemplateListingTagOrmEntity,
  TemplateEntitlementOrmEntity,
  TemplatePurchaseOrmEntity,
  MarketplaceWebhookEventOrmEntity,
  TemplateAnalyticsEventOrmEntity,
  MarketplaceCommissionRateOrmEntity,
  TemplateLikeOrmEntity,
  TemplateReviewOrmEntity,
  CreatorProfileOrmEntity,
  PageEmbeddingOrmEntity,
  PageIndexStateOrmEntity,
  AiAskEventOrmEntity,
  CommentOrmEntity,
  FormAnswerKeyOrmEntity,
  FormQuizAttemptOrmEntity,
  CalendarFeedOrmEntity,
  GoogleCalendarConnectionOrmEntity,
  GoogleCalendarSyncOrmEntity,
  SlackConnectionOrmEntity,
  SlackDeliveryOrmEntity,
  AdminActionOrmEntity,
  PageVisitOrmEntity,
];
