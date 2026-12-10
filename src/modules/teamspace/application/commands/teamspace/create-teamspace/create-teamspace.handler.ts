import { ACTIVITY_TYPES } from 'src/modules/activity/activity.types';
import { type CreateActivityService } from 'src/modules/activity/application/ports/create-activity.service.port';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/modules/activity/domain/entities/activity.entity';
import { BILLING_TYPES } from 'src/modules/billing/billing.types';
import type { WorkspaceEntitlementPort } from 'src/modules/billing/application/ports/workspace-entitlement.port';
import { BillingFeatureCode } from 'src/modules/billing/domain/constants/billing-feature-code.constant';
import { TEAMSPACE_TYPES } from 'src/modules/teamspace/teamspace.types';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

import { WORKSPACE_TYPES } from 'src/modules/workspace/workspace.types';

import { Teamspace } from 'src/modules/teamspace/domain/aggregates/teamspace/teamspace.aggregate';
import { TeamspaceMember } from 'src/modules/teamspace/domain/entities/teamspace-member.entity';
import { TeamspaceRole } from 'src/modules/teamspace/domain/enums/teamspace-role.enum';

import type { TeamspaceMemberRepository } from 'src/modules/teamspace/domain/repositories/teamspace-member.repository';
import type { TeamspaceRepository } from 'src/modules/teamspace/domain/repositories/teamspace.repository';
import type { WorkspaceMemberRepository } from 'src/modules/workspace/domain/repositories/workspace-member.repository';

import { generateSlug } from 'src/utils';

import { TeamspaceResponseDto } from '../../../dto/teamspace/response/teamspace.response.dto';
import { CreateTeamspaceCommand } from './create-teamspace.command';
import type { TeamspaceMembershipLock } from '../../../ports/teamspace-membership-lock.port';

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { teamspaceChanged } from 'src/modules/teamspace/application/realtime/teamspace-realtime.events';

@Injectable()
export class CreateTeamspaceHandler {
  constructor(
    @Inject(TEAMSPACE_TYPES.repositories.TeamspaceRepository)
    private readonly teamspaceRepository: TeamspaceRepository,

    @Inject(TEAMSPACE_TYPES.repositories.TeamspaceMemberRepository)
    private readonly teamspaceMemberRepository: TeamspaceMemberRepository,

    @Inject(WORKSPACE_TYPES.repositories.WorkspaceMemberRepository)
    private readonly workspaceMemberRepository: WorkspaceMemberRepository,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly unitOfWork: UnitOfWork,

    @Inject(TEAMSPACE_TYPES.ports.TeamspaceMembershipLock)
    private readonly membershipLock: TeamspaceMembershipLock,
    @Inject(ACTIVITY_TYPES.services.CreateActivityService)
    private readonly createActivityService: CreateActivityService,
    @Inject(BILLING_TYPES.services.WorkspaceEntitlementPort)
    private readonly entitlements: WorkspaceEntitlementPort,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(
    command: CreateTeamspaceCommand,
  ): Promise<TeamspaceResponseDto> {
    try {
      return await this.unitOfWork.runInTransaction(async (context) => {
        const workspaceMember =
          await this.workspaceMemberRepository.findByWorkspaceAndUser(
            command.workspaceId,
            command.userId,
            context,
          );

        if (!workspaceMember || workspaceMember.isGuest()) {
          throw new ForbiddenException(
            'User is not a member of this workspace',
          );
        }

        await this.membershipLock.lockForCreation(
          workspaceMember.getId(),
          command.workspaceId,
          context,
        );
        const currentMember =
          await this.workspaceMemberRepository.findByWorkspaceAndUser(
            command.workspaceId,
            command.userId,
            context,
          );
        if (
          !currentMember ||
          currentMember.getId() !== workspaceMember.getId() ||
          currentMember.isGuest()
        ) {
          throw new ForbiddenException(
            'User is not a member of this workspace',
          );
        }

        await this.entitlements.assertWithinLimit(
          command.workspaceId,
          BillingFeatureCode.MAX_TEAMSPACES,
          1,
          context,
        );

        const baseSlug = generateSlug(command.name).toLowerCase();

        let slug = baseSlug;

        const slugExists = await this.teamspaceRepository.existsBySlug(
          command.workspaceId,
          slug,
          context,
        );

        if (slugExists) {
          slug = `${baseSlug}-${Date.now().toString(36)}`;
        }

        const teamspace = Teamspace.create({
          workspaceId: command.workspaceId,
          name: command.name,
          slug,
          description: command.description ?? null,
          icon: command.icon ?? null,
          visibility: command.visibility,
          createdBy: command.userId,
        });

        const savedTeamspace = await this.teamspaceRepository.save(
          teamspace,
          context,
        );

        const owner = TeamspaceMember.create({
          teamspaceId: savedTeamspace.getId(),
          workspaceMemberId: workspaceMember.getId(),
          roleName: TeamspaceRole.OWNER,
        });

        await this.teamspaceMemberRepository.save(owner, context);
        await this.createActivityService.create(
          {
            workspaceId: command.workspaceId,
            entityType: ActivityEntityType.TEAMSPACE,
            entityId: savedTeamspace.getId(),
            actorId: command.userId,
            action: ActivityAction.TEAMSPACE_CREATED,
          },
          context,
        );

        this.realtime.publish(
          workspaceRoom(command.workspaceId),
          teamspaceChanged(savedTeamspace.getId()),
        );

        return TeamspaceResponseDto.fromDomain(savedTeamspace);
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driverError = error.driverError as {
          code?: string;
          constraint?: string;
        };
        if (
          driverError.code === '23505' &&
          driverError.constraint === 'UQ_teamspaces_workspace_slug'
        ) {
          throw new ConflictException('Teamspace slug already exists');
        }
      }
      throw error;
    }
  }
}
