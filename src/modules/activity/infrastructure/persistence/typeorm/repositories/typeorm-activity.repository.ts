import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  ADMIN_CHANGE_NOTIFIER,
  type AdminChangeNotifier,
} from 'src/shared/application/ports/realtime-publisher.port';
import { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import { ActivityModel } from '../../../../domain/entities/activity.entity';
import {
  ActivityRepository,
  FindActivityFilters,
  FindActivityResult,
  PageEditActivityInput,
  SaveActivityInput,
} from '../../../../domain/repositories/activity.repository';
import { Activity } from '../entities/activity.orm-entity';
import { ActivityMapper } from '../mappers/activity.mapper';

const READABLE_PAGE_CONDITION = `EXISTS (
  SELECT 1
  FROM pages p
  INNER JOIN workspace_members wm
    ON wm.workspace_id = p.workspace_id
   AND wm.user_id = :readableByUserId
   AND wm.membership_type = 'MEMBER'
  WHERE p.id = activity.page_id
    AND p.deleted_at IS NULL
    AND (
      p.teamspace_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM teamspace_members tm
        INNER JOIN teamspaces t ON t.id = tm.teamspace_id
        WHERE tm.teamspace_id = p.teamspace_id
          AND tm.workspace_member_id = wm.id
          AND t.deleted_at IS NULL
      )
    )
)`;

@Injectable()
export class TypeOrmActivityRepository implements ActivityRepository {
  constructor(
    @InjectRepository(Activity)
    private readonly repo: Repository<Activity>,
    @Inject(ADMIN_CHANGE_NOTIFIER)
    private readonly adminChanges: AdminChangeNotifier,
  ) {}

  private getRepo(context?: PersistenceContext): Repository<Activity> {
    return context
      ? (context as EntityManager).getRepository(Activity)
      : this.repo;
  }

  async save(
    activity: SaveActivityInput,
    context?: PersistenceContext,
  ): Promise<ActivityModel> {
    const repo = this.getRepo(context);

    const entity = ActivityMapper.toEntity(activity);

    const saved = await repo.save(entity);

    return ActivityMapper.toModel(saved);
  }

  async recordOnPage(
    input: PageEditActivityInput,
    mergeWindowMs: number | null,
    context?: PersistenceContext,
  ): Promise<void> {
    const repo = this.getRepo(context);
    if (mergeWindowMs !== null) {
      const mergeKey =
        typeof input.metadata?.pageId === 'string'
          ? input.metadata.pageId
          : input.entityId;
      // created_at is a timestamp without time zone in the session's zone, so
      // the window is measured with localtimestamp, never with a JS Date.
      const refreshed = await repo.query<unknown[]>(
        `UPDATE activities
            SET created_at = localtimestamp, field = $6,
                new_value = $7::jsonb, metadata = $8::jsonb
          WHERE id = (
            SELECT id FROM activities
             WHERE actor_id = $1
               AND action = $2
               AND entity_type = $5
               AND COALESCE(metadata ->> 'pageId', entity_id::text) = $3
               AND field IS NOT DISTINCT FROM $6
               AND created_at >= localtimestamp - $4 * interval '1 millisecond'
             ORDER BY created_at DESC
             LIMIT 1)
          RETURNING id`,
        [
          input.actorId,
          input.action,
          mergeKey,
          mergeWindowMs,
          input.entityType,
          input.field ?? null,
          input.newValue === undefined ? null : JSON.stringify(input.newValue),
          input.metadata === null ? null : JSON.stringify(input.metadata),
        ],
      );
      // The postgres driver answers UPDATE with [rows, affected count].
      const rows = Array.isArray(refreshed[0]) ? refreshed[0] : refreshed;
      if (rows.length > 0) {
        this.adminChanges.notify('activities');
        return;
      }
    }

    const [page] = await repo.query<{ workspace_id: string }[]>(
      'SELECT workspace_id FROM pages WHERE id = $1',
      [input.pageId],
    );
    if (!page) return;
    await this.save(
      {
        workspaceId: page.workspace_id,
        entityType: input.entityType,
        entityId: input.entityId,
        actorId: input.actorId,
        action: input.action,
        field: input.field ?? null,
        newValue: input.newValue ?? null,
        metadata: input.metadata,
        pageId: input.pageId,
      },
      context,
    );
  }

  async findMany(filters: FindActivityFilters): Promise<FindActivityResult> {
    const limit = this.normalizeLimit(filters.limit);

    const qb = this.repo
      .createQueryBuilder('activity')
      .where('activity.workspaceId = :workspaceId', {
        workspaceId: filters.workspaceId,
      });

    if (filters.projectId) {
      qb.andWhere('activity.projectId = :projectId', {
        projectId: filters.projectId,
      });
    }

    if (filters.entityType) {
      qb.andWhere('activity.entityType = :entityType', {
        entityType: filters.entityType,
      });
    }

    if (filters.entityId) {
      qb.andWhere('activity.entityId = :entityId', {
        entityId: filters.entityId,
      });
    }

    if (filters.actorId) {
      qb.andWhere('activity.actorId = :actorId', {
        actorId: filters.actorId,
      });
    }

    if (filters.action) {
      qb.andWhere('activity.action = :action', {
        action: filters.action,
      });
    }

    if (filters.pageId) {
      qb.andWhere('activity.pageId = :pageId', { pageId: filters.pageId });
    }

    if (filters.excludeEntityTypes?.length) {
      qb.andWhere('activity.entityType NOT IN (:...excludeEntityTypes)', {
        excludeEntityTypes: filters.excludeEntityTypes,
      });
    }

    if (filters.readableByUserId) {
      qb.andWhere(READABLE_PAGE_CONDITION, {
        readableByUserId: filters.readableByUserId,
      });
    }

    if (filters.cursor) {
      qb.andWhere('activity.createdAt < :cursor', {
        cursor: new Date(filters.cursor),
      });
    }

    const rows = await qb
      .orderBy('activity.createdAt', 'DESC')
      .addOrderBy('activity.id', 'DESC')
      .take(limit + 1)
      .getMany();

    const hasNextPage = rows.length > limit;
    const items = rows
      .slice(0, limit)
      .map((row) => ActivityMapper.toModel(row));
    const nextCursor =
      hasNextPage && items.length
        ? items[items.length - 1].createdAt.toISOString()
        : null;

    return {
      items,
      nextCursor,
    };
  }

  private normalizeLimit(limit?: number): number {
    if (!limit || Number.isNaN(limit)) {
      return 20;
    }

    return Math.min(Math.max(limit, 1), 100);
  }
}
