import { Page } from 'src/modules/content/domain/aggregates/page/page.aggregate';
import { PageBlock } from 'src/modules/content/domain/entities/page-block.entity';

export class PageResponseDto {
  id: string;

  workspace_id: string;

  teamspace_id: string | null;

  parent_page_id: string | null;

  public_subdomain: string | null;

  title: string;

  slug: string | null;

  icon: string | null;

  cover_url: string | null;

  canEdit: boolean;

  canLock: boolean;

  isLocked: boolean;

  lockedAt: Date | null;

  lockedBy: string | null;

  created_by: string;

  blocks?: PageBlock[];

  createdAt: Date;

  updatedAt: Date;

  deletedAt: Date | null;

  deletedBy: string | null;

  static fromDomain(
    page: Page,
    options?: {
      canEdit?: boolean;
      canLock?: boolean;
    },
  ): PageResponseDto {
    const dto = new PageResponseDto();

    dto.id = page.getId();

    dto.workspace_id = page.getWorkspaceId();

    dto.teamspace_id = page.getTeamspaceId();

    dto.parent_page_id = page.getParentPageId();
    dto.public_subdomain = page.getPublicSubdomain();

    dto.title = page.getTitle();

    dto.slug = page.getSlug();

    dto.icon = page.getIcon();

    dto.cover_url = page.getCoverUrl();

    dto.canEdit = options?.canEdit ?? false;

    dto.canLock = options?.canLock ?? false;

    dto.isLocked = page.isLocked();

    dto.lockedAt = page.getLockedAt();

    dto.lockedBy = page.getLockedBy();

    dto.created_by = page.getCreatedBy();

    dto.createdAt = page.getCreatedAt();

    dto.updatedAt = page.getUpdatedAt();

    dto.deletedAt = page.getDeletedAt();

    dto.deletedBy = page.getDeletedBy();

    return dto;
  }
}
