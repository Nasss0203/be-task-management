import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { activeTransactionManager } from 'src/common/helper/unit-work.typeorm';
import {
  WorkspacePermissionReader,
  WorkspacePermissionSubject,
} from 'src/modules/permission/application/ports/workspace-permission-reader.port';
import { WorkspaceMemberOrmEntity } from 'src/modules/workspace/infrastructure/persistence/typeorm/entities/workspace-member.orm-entity';
import { Repository } from 'typeorm';

@Injectable()
export class TypeOrmWorkspacePermissionReader implements WorkspacePermissionReader {
  constructor(
    @InjectRepository(WorkspaceMemberOrmEntity)
    private readonly workspaceMemberRepository: Repository<WorkspaceMemberOrmEntity>,
  ) {}

  async findMembership(
    workspaceId: string,
    userId: string,
    includeDeletedWorkspace = false,
  ): Promise<WorkspacePermissionSubject | null> {
    const query = (
      activeTransactionManager()?.getRepository(WorkspaceMemberOrmEntity) ??
      this.workspaceMemberRepository
    )
      .createQueryBuilder('membership')
      .where('membership.workspace_id = :workspaceId', { workspaceId })
      .andWhere('membership.user_id = :userId', { userId });

    if (!includeDeletedWorkspace) {
      query.innerJoin(
        'membership.workspace',
        'workspace',
        'workspace.deleted_at IS NULL',
      );
    }

    const membership = await query.getOne();
    return membership
      ? {
          workspaceId: membership.workspaceId,
          userId: membership.userId,
          membershipType: membership.membershipType,
          role: membership.roleName,
        }
      : null;
  }
}
