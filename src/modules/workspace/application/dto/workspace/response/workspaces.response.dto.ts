import type { WorkspacePlan } from 'src/modules/billing/application/ports/workspace-entitlement.port';
import { Workspace } from 'src/modules/workspace/domain/aggregates/workspace/workspace.aggregate';
import { WorkspaceLayoutMode } from 'src/modules/workspace/domain/enums/workspace-layout-mode.enum';
import { WorkspaceMembershipType } from 'src/modules/workspace/domain/enums/workspace-membership-type.enum';

export class WorkspaceResponseDto {
  id: string;

  name: string;

  slug: string;

  icon: string | null;

  layoutMode: WorkspaceLayoutMode;

  createdAt: Date;

  updatedAt: Date;

  deletedAt: Date | null;

  deletedBy: string | null;

  createdBy: string | null;

  membershipType?: WorkspaceMembershipType;

  plan?: WorkspacePlan;

  static fromDomain(workspace: Workspace): WorkspaceResponseDto {
    return {
      id: workspace.getId(),
      name: workspace.getName(),
      slug: workspace.getSlug(),
      icon: workspace.getIcon(),
      layoutMode: workspace.getLayoutMode(),
      createdAt: workspace.getCreatedAt(),
      updatedAt: workspace.getUpdatedAt(),
      deletedAt: workspace.getDeletedAt(),
      deletedBy: workspace.getDeletedBy(),
      createdBy: workspace.getCreatedBy(),
    };
  }
}

export type WorkspaceAccessResponseDto = {
  user_id: string;
  workspace_id: string;
  membership_type: WorkspaceMembershipType;
  roles: string[];
  permissions: string[];
};
