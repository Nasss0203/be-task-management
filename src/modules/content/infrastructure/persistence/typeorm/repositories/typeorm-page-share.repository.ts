import { withPagePermissionWriteLock } from 'src/shared/infrastructure/persistence/page-permission-write-lock';
import { Injectable } from '@nestjs/common';

import { DataSource, EntityManager, Repository } from 'typeorm';

import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';

import type {
  PageShareDetails,
  PageShareRepository,
  PageShareUserDetails,
} from '../../../../domain/repositories/page-share.repository';

import type { PageShare } from '../../../../domain/entities/page-share.entity';

import { PageShareStatus } from 'src/modules/content/domain/constants/page-share-status.constant';
import { PageShareOrmEntity } from '../entities/page-share.orm-entity';
import { PageShareMapper } from '../mappers/page-share.mapper';

@Injectable()
export class TypeOrmPageShareRepository implements PageShareRepository {
  constructor(private readonly dataSource: DataSource) {}

  private resolveRepository(
    context?: PersistenceContext,
  ): Repository<PageShareOrmEntity> {
    if (context) {
      const manager = context as EntityManager;

      return manager.getRepository(PageShareOrmEntity);
    }

    return this.dataSource.getRepository(PageShareOrmEntity);
  }

  async save(
    pageShare: PageShare,
    context?: PersistenceContext,
  ): Promise<PageShare> {
    const manager = context
      ? (context as EntityManager)
      : this.dataSource.manager;
    return withPagePermissionWriteLock(
      manager,
      pageShare.getPageId(),
      async (transaction) => {
        const saved = await transaction
          .getRepository(PageShareOrmEntity)
          .save(PageShareMapper.toOrm(pageShare));
        return PageShareMapper.toDomain(saved);
      },
    );
  }

  async findById(
    id: string,
    context?: PersistenceContext,
  ): Promise<PageShare | null> {
    const repository = this.resolveRepository(context);

    const orm = await repository.findOne({
      where: {
        id,
      },
    });

    return orm ? PageShareMapper.toDomain(orm) : null;
  }

  async findByPageAndUser(
    pageId: string,
    userId: string,
    context?: PersistenceContext,
  ): Promise<PageShare | null> {
    const repository = this.resolveRepository(context);

    const orm = await repository.findOne({
      where: {
        page_id: pageId,
        user_id: userId,
      },
    });

    return orm ? PageShareMapper.toDomain(orm) : null;
  }

  async findByPageId(
    pageId: string,
    context?: PersistenceContext,
  ): Promise<PageShare[]> {
    const repository = this.resolveRepository(context);

    const rows = await repository.find({
      where: {
        page_id: pageId,
      },
      order: {
        created_at: 'ASC',
      },
    });

    return rows.map((row) => PageShareMapper.toDomain(row));
  }

  async findByUserId(
    userId: string,
    context?: PersistenceContext,
  ): Promise<PageShare[]> {
    const repository = this.resolveRepository(context);

    const entities = await repository
      .createQueryBuilder('share')
      .innerJoin('pages', 'page', 'page.id = share.page_id')
      .innerJoin(
        'workspace_members',
        'member',
        'member.workspace_id = page.workspace_id AND member.user_id = share.user_id',
      )
      .innerJoin(
        'workspaces',
        'workspace',
        'workspace.id = page.workspace_id AND workspace.deleted_at IS NULL',
      )
      .where('share.user_id = :userId', { userId })
      .andWhere('share.status = :status', {
        status: PageShareStatus.ACCEPTED,
      })
      .orderBy('share.created_at', 'DESC')
      .getMany();

    return entities.map((entity) => PageShareMapper.toDomain(entity));
  }

  async findDetailsByPageId(
    pageId: string,
    context?: PersistenceContext,
  ): Promise<PageShareDetails[]> {
    const repository = this.resolveRepository(context);

    const rows = await repository
      .createQueryBuilder('share')
      .innerJoin('users', 'user', 'user.id = share.user_id')
      .innerJoin('pages', 'page', 'page.id = share.page_id')
      .innerJoin(
        'workspace_members',
        'member',
        'member.workspace_id = page.workspace_id AND member.user_id = share.user_id',
      )
      .leftJoin('user_profiles', 'profile', 'profile.user_id = user.id')
      .select('share.id', 'id')
      .addSelect('share.user_id', 'userId')
      .addSelect('share.access_level', 'accessLevel')
      .addSelect('share.status', 'status')
      .addSelect('share.created_by', 'createdBy')
      .addSelect('share.created_at', 'createdAt')
      .addSelect('share.updated_at', 'updatedAt')
      .addSelect('user.id', 'userInfoId')
      .addSelect('user.username', 'username')
      .addSelect('user.email', 'email')
      .addSelect('user.avatar_url', 'avatarUrl')
      .addSelect('profile.display_name', 'profileDisplayName')
      .addSelect('profile.full_name', 'profileFullName')
      .where('share.page_id = :pageId', {
        pageId,
      })
      .orderBy('share.created_at', 'ASC')
      .getRawMany<{
        id: string;
        userId: string;
        accessLevel: PageShareDetails['accessLevel'];
        status: PageShareStatus;
        createdBy: string;
        createdAt: Date;
        updatedAt: Date;
        userInfoId: string;
        username: string;
        email: string;
        avatarUrl: string | null;
        profileDisplayName: string | null;
        profileFullName: string | null;
      }>();

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      accessLevel: row.accessLevel,
      status: row.status,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      user: {
        id: row.userInfoId,
        username: row.username,
        displayName:
          row.profileDisplayName ?? row.profileFullName ?? row.username,
        email: row.email,
        avatarUrl: row.avatarUrl,
      },
    }));
  }

  async deleteByPageAndUser(
    pageId: string,
    userId: string,
    context?: PersistenceContext,
  ): Promise<void> {
    const manager = context
      ? (context as EntityManager)
      : this.dataSource.manager;
    await withPagePermissionWriteLock(manager, pageId, async (transaction) => {
      await transaction.getRepository(PageShareOrmEntity).delete({
        page_id: pageId,
        user_id: userId,
      });
    });
  }

  async exists(
    pageId: string,
    userId: string,
    context?: PersistenceContext,
  ): Promise<boolean> {
    const repository = this.resolveRepository(context);

    return repository.exists({
      where: {
        page_id: pageId,
        user_id: userId,
      },
    });
  }

  async searchCandidates(
    pageId: string,
    currentUserId: string,
    keyword: string,
    limit = 10,
    context?: PersistenceContext,
  ): Promise<PageShareUserDetails[]> {
    const normalizedKeyword = keyword.trim();

    if (!normalizedKeyword) {
      return [];
    }

    const repository = this.resolveRepository(context);

    const safeLimit = Math.min(Math.max(limit, 1), 20);

    const searchPattern = `%${normalizedKeyword}%`;

    const rows = await repository.manager
      .createQueryBuilder()

      .select('candidate.id', 'id')

      .addSelect('candidate.username', 'username')

      .addSelect('candidate.email', 'email')

      .addSelect('candidate.avatar_url', 'avatarUrl')

      .addSelect('profile.display_name', 'profileDisplayName')

      .addSelect('profile.full_name', 'profileFullName')

      .from('users', 'candidate')

      .leftJoin('user_profiles', 'profile', 'profile.user_id = candidate.id')

      /**
       * Không trả chính user
       * đang thao tác.
       */
      .where('candidate.id <> :currentUserId', {
        currentUserId,
      })

      /**
       * Chỉ user active.
       */
      .andWhere('candidate.is_active = true')

      /**
       * Không lấy user đã
       * soft delete.
       */
      .andWhere('candidate.deleted_at IS NULL')

      /**
       * Search theo:
       * - email
       * - username
       * - display name
       * - full name
       */
      .andWhere(
        `
				(
					candidate.email ILIKE :searchPattern
					OR candidate.username ILIKE :searchPattern
					OR profile.display_name ILIKE :searchPattern
					OR profile.full_name ILIKE :searchPattern
				)
				`,
        {
          searchPattern,
        },
      )

      /**
       * Không trả user đã có
       * DIRECT PageShare
       * trên chính Page này.
       *
       * Không kiểm tra:
       * - WorkspaceMember
       * - TeamspaceMember
       * - ancestor PageShare
       */
      .andWhere(
        `
				NOT EXISTS (
					SELECT 1
					FROM page_shares existing_share
					INNER JOIN pages shared_page
						ON shared_page.id = existing_share.page_id
					INNER JOIN workspace_members share_member
						ON share_member.workspace_id = shared_page.workspace_id
						AND share_member.user_id = existing_share.user_id
					WHERE existing_share.page_id = :pageId
						AND existing_share.user_id = candidate.id
				)
				`,
        {
          pageId,
        },
      )

      .orderBy('candidate.username', 'ASC')

      .limit(safeLimit)

      .getRawMany<{
        id: string;
        username: string;
        email: string;
        avatarUrl: string | null;

        profileDisplayName: string | null;

        profileFullName: string | null;
      }>();

    return rows.map((row) => ({
      id: row.id,

      username: row.username,

      displayName:
        row.profileDisplayName ?? row.profileFullName ?? row.username,

      email: row.email,

      avatarUrl: row.avatarUrl,
    }));
  }
}
