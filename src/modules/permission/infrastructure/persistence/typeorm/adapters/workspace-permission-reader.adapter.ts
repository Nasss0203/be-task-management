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
  ): Promise<WorkspacePermissionSubject | null> {
    const membership = await (
      activeTransactionManager()?.getRepository(WorkspaceMemberOrmEntity) ??
      this.workspaceMemberRepository
    ).findOne({
      select: {
        workspaceId: true,
        userId: true,
        membershipType: true,
        roleName: true,
      },
      where: {
        workspaceId,
        userId,
      },
    });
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
