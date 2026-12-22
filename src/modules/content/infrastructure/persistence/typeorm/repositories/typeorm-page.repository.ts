import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Page } from 'src/modules/content/domain/aggregates/page/page.aggregate';
import type {
  AccessiblePageCounts,
  PageRepository,
  PageTitle,
  VisitedPage,
} from 'src/modules/content/domain/repositories/page.repository';
import { WorkspaceMembershipType } from 'src/modules/workspace/domain/enums/workspace-membership-type.enum';
import {
  ADMIN_CHANGE_NOTIFIER,
  type AdminChangeNotifier,
} from 'src/shared/application/ports/realtime-publisher.port';
import { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import { EntityManager, In } from 'typeorm';
import { PageOrmEntity } from '../entities/page.orm-entity';
import { PageMapper } from '../mappers/page.mapper';

// Pages of an archived (soft-deleted) teamspace stay hidden until it is restored.
const ACTIVE_TEAMSPACE_CONDITION = `NOT EXISTS (
  SELECT 1 FROM teamspaces archived_teamspace
  WHERE archived_teamspace.id = page.teamspace_id
    AND archived_teamspace.deleted_at IS NOT NULL
)`;

@Injectable()
export class TypeOrmPageRepository implements PageRepository {
  async lockGlobalSubdomainAllocation(
    context: PersistenceContext,
  ): Promise<void> {
    await this.resolveRepo(context).query(
      "SELECT pg_advisory_xact_lock(hashtextextended('content-public-subdomain-allocation', 0))",
    );
  }

  async existsByPublicSubdomain(
    subdomain: string,
    context: PersistenceContext,
  ): Promise<boolean> {
    return this.resolveRepo(context).exists({
      where: { public_subdomain: subdomain },
      withDeleted: true,
    });
  }
  async lockWorkspaceHierarchy(
    workspaceId: string,
    context: PersistenceContext,
  ): Promise<void> {
    // Shared by publication and Page writers. Always acquire before site row locks.
    await this.resolveRepo(context).query(
      "SELECT pg_advisory_xact_lock(hashtextextended('content-publication:' || $1::text, 0))",
      [workspaceId],
    );
  }
  constructor(
    @InjectRepository(PageOrmEntity)
    private readonly repo: Repository<PageOrmEntity>,
    @Inject(ADMIN_CHANGE_NOTIFIER)
    private readonly adminChanges: AdminChangeNotifier,
  ) {}

  private resolveRepo(context?: PersistenceContext): Repository<PageOrmEntity> {
    if (context) {
      return (context as EntityManager).getRepository(PageOrmEntity);
    }
    return this.repo;
  }

  async findById(
    id: string,
    context?: PersistenceContext,
  ): Promise<Page | null> {
    const orm = await this.resolveRepo(context).findOne({
      where: { id },
    });
    return orm ? PageMapper.toDomain(orm) : null;
  }

  async findByWorkspace(
    workspaceId: string,
    context?: PersistenceContext,
  ): Promise<Page[]> {
    const orms = await this.resolveRepo(context).find({
      where: { workspace_id: workspaceId },
      order: { createdAt: 'ASC' },
    });
    return orms.map((orm) => PageMapper.toDomain(orm));
  }

  async findDeletedByWorkspace(
    workspaceId: string,
    context?: PersistenceContext,
  ): Promise<Page[]> {
    const qb = this.resolveRepo(context)
      .createQueryBuilder('page')
      .withDeleted()
      .where('page.workspace_id = :workspaceId', { workspaceId })
      .andWhere('page.deleted_at IS NOT NULL')
      .orderBy('page.deleted_at', 'DESC');
    const orms = await qb.getMany();
    return orms.map((orm) => PageMapper.toDomain(orm));
  }

  async save(page: Page, context?: PersistenceContext): Promise<Page> {
    const repo = this.resolveRepo(context);
    const orm = PageMapper.toOrm(page);
    const saved = await repo.save(orm);
    return PageMapper.toDomain(saved);
  }

  async touch(id: string, context?: PersistenceContext): Promise<void> {
    await this.resolveRepo(context).update(id, { updatedAt: new Date() });
  }

  async setLocked(
    id: string,
    lockedBy: string | null,
    context?: PersistenceContext,
  ): Promise<void> {
    const query = this.resolveRepo(context)
      .createQueryBuilder()
      .update(PageOrmEntity)
      .where('id = :id', { id });

    if (lockedBy) {
      await query
        .set({ lockedAt: () => 'now()', lockedBy })
        .andWhere('locked_at IS NULL')
        .execute();
      return;
    }

    await query
      .set({ lockedAt: null, lockedBy: null })
      .andWhere('locked_at IS NOT NULL')
      .execute();
  }

  async delete(id: string, context?: PersistenceContext): Promise<void> {
    await this.resolveRepo(context).softDelete(id);
  }
  async deletePermanently(
    id: string,
    context?: PersistenceContext,
  ): Promise<void> {
    const repo = this.resolveRepo(context);
    const manager = repo.manager;

    // Detaching children would make them roots without public reservations.
    const children = await manager
      .getRepository(PageOrmEntity)
      .createQueryBuilder('page')
      .withDeleted()
      .where('page.parent_page_id = :id', { id })
      .getCount();
    if (children > 0)
      throw new ConflictException(
        'Move or permanently delete child Pages before deleting their parent',
      );

    await repo.delete({
      id,
    });
  }

  async existsBySlug(
    workspaceId: string,
    slug: string,
    context?: PersistenceContext,
  ): Promise<boolean> {
    const count = await this.resolveRepo(context).count({
      where: { workspace_id: workspaceId, slug },
    });
    return count > 0;
  }

  async findDeletedById(
    id: string,
    context?: PersistenceContext,
  ): Promise<Page | null> {
    const orm = await this.resolveRepo(context).findOne({
      where: { id },
      withDeleted: true,
    });
    if (orm && orm.deletedAt !== null) {
      return PageMapper.toDomain(orm);
    }
    return null;
  }

  async findAccessibleByWorkspace(
    workspaceId: string,
    userId: string,
    context?: PersistenceContext,
  ): Promise<Page[]> {
    const orms = await this.accessiblePages(workspaceId, userId, context)
      .distinct(true)
      .orderBy('page.created_at', 'ASC')
      .getMany();

    return orms.map((orm) => PageMapper.toDomain(orm));
  }

  async findAccessibleByExactTitle(
    workspaceId: string,
    userId: string,
    title: string,
    context?: PersistenceContext,
  ): Promise<Page[]> {
    // The same comparison the AI resolver made in memory: NFC, any case.
    const orms = await this.accessiblePages(workspaceId, userId, context)
      .andWhere(
        'lower(normalize(page.title, NFC)) = lower(normalize(:title, NFC))',
        { title: title.trim() },
      )
      .orderBy('page.created_at', 'ASC')
      .getMany();

    return orms.map((orm) => PageMapper.toDomain(orm));
  }

  async findAccessibleTitlesByWorkspace(
    workspaceId: string,
    userId: string,
    context?: PersistenceContext,
  ): Promise<PageTitle[]> {
    // Both membership joins are unique, so no row repeats without DISTINCT.
    return this.accessiblePages(workspaceId, userId, context)
      .select('page.id', 'id')
      .addSelect('page.title', 'title')
      .orderBy('page.created_at', 'ASC')
      .getRawMany<PageTitle>();
  }

  /** Live Pages of the workspace the user may read (teamspace rules included). */
  async findRecentlyVisited(
    workspaceId: string,
    userId: string,
    limit: number,
    context?: PersistenceContext,
  ): Promise<VisitedPage[]> {
    const { entities, raw } = await this.accessiblePages(
      workspaceId,
      userId,
      context,
    )
      .innerJoin(
        'page_visits',
        'visit',
        'visit.page_id = page.id AND visit.user_id = :userId',
      )
      .addSelect('visit.visited_at', 'visit_visited_at')
      .orderBy('visit.visited_at', 'DESC')
      .limit(limit)
      .getRawAndEntities<{ page_id: string; visit_visited_at: Date }>();
    const visitedAt = new Map(
      raw.map((row) => [row.page_id, row.visit_visited_at]),
    );

    return entities.map((orm) => ({
      page: PageMapper.toDomain(orm),
      visitedAt: visitedAt.get(orm.id) as Date,
    }));
  }

  async countAccessibleByWorkspace(
    workspaceId: string,
    userId: string,
    context?: PersistenceContext,
  ): Promise<AccessiblePageCounts> {
    const counts = await this.accessiblePages(workspaceId, userId, context)
      .select('COUNT(page.id)::int', 'pages')
      .addSelect(
        `COUNT(page.id) FILTER (WHERE page.updated_at >= now() - interval '7 days')::int`,
        'updatedLast7Days',
      )
      .addSelect(
        `COALESCE(SUM((
          SELECT COUNT(*)
          FROM databases page_database
          WHERE page_database.page_id = page.id
            AND EXISTS (
              SELECT 1 FROM page_blocks block
              WHERE block.page_id = page.id
                AND block.type = 'DATABASE_VIEW'
                AND block.deleted_at IS NULL
                AND block.data_config ->> 'database_id' = page_database.id::text
            )
        )), 0)::int`,
        'databases',
      )
      .getRawOne<AccessiblePageCounts>();

    return {
      pages: counts?.pages ?? 0,
      databases: counts?.databases ?? 0,
      updatedLast7Days: counts?.updatedLast7Days ?? 0,
    };
  }

  private accessiblePages(
    workspaceId: string,
    userId: string,
    context?: PersistenceContext,
  ): SelectQueryBuilder<PageOrmEntity> {
    const qb = this.resolveRepo(context)
      .createQueryBuilder('page')

      /**
       * User phải là member của Workspace.
       */
      .innerJoin(
        'workspace_members',
        'workspace_member',
        `
          workspace_member.workspace_id = page.workspace_id
          AND workspace_member.user_id = :userId
          AND workspace_member.membership_type = :membershipType
        `,
        { userId, membershipType: WorkspaceMembershipType.MEMBER },
      )
      .innerJoin(
        'workspaces',
        'workspace',
        'workspace.id = page.workspace_id AND workspace.deleted_at IS NULL',
      )

      /**
       * Nếu Page thuộc Teamspace,
       * kiểm tra user có membership trong Teamspace đó không.
       */
      .leftJoin(
        'teamspace_members',
        'teamspace_member',
        `
        teamspace_member.teamspace_id = page.teamspace_id
        AND teamspace_member.workspace_member_id = workspace_member.id
      `,
      )

      .where('page.workspace_id = :workspaceId', {
        workspaceId,
      })

      .andWhere(
        '(page.teamspace_id IS NULL OR teamspace_member.id IS NOT NULL)',
      )
      .andWhere(ACTIVE_TEAMSPACE_CONDITION);

    return qb;
  }

  async findAccessibleDeletedByWorkspace(
    workspaceId: string,
    userId: string,
    context?: PersistenceContext,
  ): Promise<Page[]> {
    const qb = this.resolveRepo(context)
      .createQueryBuilder('page')
      .withDeleted()
      .innerJoin(
        'workspace_members',
        'workspace_member',
        `
          workspace_member.workspace_id = page.workspace_id
          AND workspace_member.user_id = :userId
          AND workspace_member.membership_type = :membershipType
        `,
        { userId, membershipType: WorkspaceMembershipType.MEMBER },
      )

      .leftJoin(
        'teamspace_members',
        'teamspace_member',
        `
        teamspace_member.teamspace_id = page.teamspace_id
        AND teamspace_member.workspace_member_id = workspace_member.id
      `,
      )

      .where('page.workspace_id = :workspaceId', {
        workspaceId,
      })

      .andWhere('page.deleted_at IS NOT NULL')
      .andWhere(
        '(page.teamspace_id IS NULL OR teamspace_member.id IS NOT NULL)',
      )
      .andWhere(ACTIVE_TEAMSPACE_CONDITION)
      .distinct(true)
      .orderBy('page.deleted_at', 'DESC');

    const orms = await qb.getMany();

    return orms.map((orm) => PageMapper.toDomain(orm));
  }

  async softDeleteHierarchy(
    pageId: string,
    deletedBy: string,
    context?: PersistenceContext,
  ): Promise<void> {
    const manager = context as EntityManager;

    await manager.query(
      `
    WITH RECURSIVE page_tree AS (
      SELECT id
      FROM pages
      WHERE id = $1
        AND deleted_at IS NULL

      UNION ALL

      SELECT child.id
      FROM pages child
      INNER JOIN page_tree parent
        ON child.parent_page_id = parent.id
      WHERE child.deleted_at IS NULL
    )
    UPDATE pages
    SET
      deleted_at = NOW(),
      deleted_by = $2
    WHERE id IN (
      SELECT id
      FROM page_tree
    )
    `,
      [pageId, deletedBy],
    );
    this.adminChanges.notify('workspaces');
  }

  async restoreHierarchy(
    pageId: string,
    context?: PersistenceContext,
  ): Promise<void> {
    const manager = context as EntityManager;

    await manager.query(
      `
    WITH RECURSIVE

    target_page AS (
      SELECT
        id,
        parent_page_id,
        deleted_at
      FROM pages
      WHERE id = $1
        AND deleted_at IS NOT NULL
    ),

    -- Đi ngược lên để restore các Parent cần thiết
    ancestors AS (
      SELECT
        p.id,
        p.parent_page_id
      FROM pages p
      INNER JOIN target_page target
        ON p.id = target.parent_page_id
      WHERE p.deleted_at IS NOT NULL

      UNION ALL

      SELECT
        parent.id,
        parent.parent_page_id
      FROM pages parent
      INNER JOIN ancestors child
        ON parent.id = child.parent_page_id
      WHERE parent.deleted_at IS NOT NULL
    ),

    -- Restore target + descendants bị xóa cùng đợt với target
    descendants AS (
      SELECT
        target.id
      FROM target_page target

      UNION ALL

      SELECT
        child.id
      FROM pages child
      INNER JOIN descendants parent
        ON child.parent_page_id = parent.id
      INNER JOIN target_page target
        ON child.deleted_at = target.deleted_at
      WHERE child.deleted_at IS NOT NULL
    ),

    restore_ids AS (
      SELECT id FROM ancestors

      UNION

      SELECT id FROM descendants
    )

    UPDATE pages
    SET
      deleted_at = NULL,
      deleted_by = NULL
    WHERE id IN (
      SELECT id
      FROM restore_ids
    )
    `,
      [pageId],
    );
    this.adminChanges.notify('workspaces');
  }

  async moveHierarchy(
    pageId: string,
    parentPageId: string | null,
    teamspaceId: string | null,
    context?: PersistenceContext,
    publicSubdomain?: string | null,
  ): Promise<void> {
    const manager = context as EntityManager;

    await manager.query(
      `
      WITH RECURSIVE page_tree AS (
        SELECT id
        FROM pages
        WHERE id = $1
          AND deleted_at IS NULL

        UNION ALL

        SELECT child.id
        FROM pages child
        INNER JOIN page_tree parent
          ON child.parent_page_id = parent.id
        WHERE child.deleted_at IS NULL
      )

      UPDATE pages
      SET
        teamspace_id = $3,
        parent_page_id = CASE
          WHEN id = $1 THEN $2
          ELSE parent_page_id
        END,
        public_subdomain = CASE WHEN id = $1 THEN $4 ELSE public_subdomain END,
        updated_at = NOW()
      WHERE id IN (
        SELECT id
        FROM page_tree
      )
    `,
      [pageId, parentPageId, teamspaceId, publicSubdomain ?? null],
    );
    this.adminChanges.notify('workspaces');
  }

  async findDescendants(
    pageId: string,
    context?: PersistenceContext,
  ): Promise<Page[]> {
    const repo = this.resolveRepo(context);
    const manager = repo.manager;

    const rows = await manager.query<
      Array<{
        id: string;
      }>
    >(
      `
      WITH RECURSIVE page_tree AS (
        SELECT
          id,
          parent_page_id,
          ARRAY[$1::uuid, id] AS visited
        FROM pages
        WHERE parent_page_id = $1
          AND deleted_at IS NULL

        UNION ALL

        SELECT
          child.id,
          child.parent_page_id,
          parent.visited || child.id
        FROM pages child
        INNER JOIN page_tree parent
          ON child.parent_page_id = parent.id
        WHERE child.deleted_at IS NULL
          AND NOT child.id = ANY(parent.visited)
      )

      SELECT id
      FROM page_tree
    `,
      [pageId],
    );

    if (rows.length === 0) {
      return [];
    }

    const ids = rows.map((row) => row.id);

    const orms = await repo.find({
      where: {
        id: In(ids),
      },
      order: {
        createdAt: 'ASC',
      },
    });

    return orms.map((orm) => PageMapper.toDomain(orm));
  }
}
