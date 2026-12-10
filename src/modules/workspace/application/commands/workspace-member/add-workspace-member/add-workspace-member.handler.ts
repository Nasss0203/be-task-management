import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ACTIVITY_TYPES } from 'src/modules/activity/activity.types';
import { type CreateActivityService } from 'src/modules/activity/application/ports/create-activity.service.port';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/modules/activity/domain/entities/activity.entity';
import { BILLING_TYPES } from 'src/modules/billing/billing.types';
import type { WorkspaceEntitlementPort } from 'src/modules/billing/application/ports/workspace-entitlement.port';
import { BillingFeatureCode } from 'src/modules/billing/domain/constants/billing-feature-code.constant';
import { WorkspaceMemberResponseDto } from 'src/modules/workspace/application/dto/workspace-member/response/workspace-member.response.dto';
import { WorkspaceMember } from 'src/modules/workspace/domain/aggregates/workspace-member/workspace-member.aggregate';
import { WorkspaceRole } from 'src/modules/workspace/domain/enums/workspace-role.enum';
import type { WorkspaceMemberRepository } from 'src/modules/workspace/domain/repositories/workspace-member.repository';
import { WORKSPACE_TYPES } from 'src/modules/workspace/workspace.types';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import { type UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

import { AddWorkspaceMemberCommand } from './add-workspace-member.command';

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  userRoom,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { workspaceChanged } from 'src/modules/workspace/application/realtime/workspace-realtime.events';

@Injectable()
export class AddWorkspaceMemberHandler {
  constructor(
    @Inject(WORKSPACE_TYPES.repositories.WorkspaceMemberRepository)
    private readonly workspaceMemberRepository: WorkspaceMemberRepository,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,

    @Inject(ACTIVITY_TYPES.services.CreateActivityService)
    private readonly createActivityService: CreateActivityService,

    @Inject(BILLING_TYPES.services.WorkspaceEntitlementPort)
    private readonly entitlements: WorkspaceEntitlementPort,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(
    command: AddWorkspaceMemberCommand,
  ): Promise<WorkspaceMemberResponseDto> {
    return this.uow.runInTransaction(async (manager) => {
      const roleName = command.roleName ?? WorkspaceRole.OWNER;

      if ([WorkspaceRole.OWNER].includes(roleName)) {
        const actorMember =
          command.addedBy &&
          (await this.workspaceMemberRepository.findByWorkspaceAndUser(
            command.workspaceId,
            command.addedBy,
            manager,
          ));

        if (!actorMember || actorMember.getRole() !== WorkspaceRole.OWNER) {
          throw new ForbiddenException(
            'Only workspace owner can add owner or admin members',
          );
        }
      }

      const existed =
        await this.workspaceMemberRepository.findByWorkspaceAndUser(
          command.workspaceId,
          command.userId,
          manager,
        );

      if (existed?.isMember()) {
        throw new ConflictException('User already belongs to this workspace');
      }

      await this.entitlements.assertWithinLimit(
        command.workspaceId,
        BillingFeatureCode.MAX_MEMBERS,
        1,
        manager,
      );

      let member: WorkspaceMember;

      if (existed) {
        existed.promoteToMember(roleName);
        member = await this.workspaceMemberRepository.save(existed, manager);
      } else {
        member = await this.workspaceMemberRepository.save(
          WorkspaceMember.createMember({
            workspaceId: command.workspaceId,
            userId: command.userId,
            role: roleName,
          }),
          manager,
        );
      }

      await this.createActivityService.create(
        {
          workspaceId: command.workspaceId,
          entityType: ActivityEntityType.WORKSPACE,
          entityId: command.workspaceId,
          actorId: command.addedBy,
          action: ActivityAction.WORKSPACE_MEMBER_JOINED,
          metadata: {
            userId: command.userId,
            roleName,
          },
        },
        manager,
      );

      const changed = workspaceChanged(command.workspaceId);
      this.realtime.publish(workspaceRoom(command.workspaceId), changed);
      this.realtime.publish(userRoom(command.userId), changed);

      return WorkspaceMemberResponseDto.fromDomain(member);
    });
  }
}
