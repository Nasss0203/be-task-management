import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { PageBlock } from 'src/modules/content/domain/entities/page-block.entity';
import type { PageBlockRepository } from 'src/modules/content/domain/repositories/page-block.repository';
import { PageBlockType } from 'src/shared/domain/page-block-type.enum';
import { lockPageBlockOrder } from 'src/shared/infrastructure/persistence/page-block-order-lock';
import { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import { EntityManager, IsNull, MoreThanOrEqual } from 'typeorm';
import { PageBlockOrmEntity } from '../entities/page-block.orm-entity';
import { PageBlockMapper } from '../mappers/page-block.mapper';

const SHIFT_PARKING_OFFSET = 1_000_000_000;

@Injectable()
export class TypeOrmPageBlockRepository implements PageBlockRepository {
  constructor(
    @InjectRepository(PageBlockOrmEntity)
    private readonly repo: Repository<PageBlockOrmEntity>,
  ) {}

  private resolveRepo(
    context?: PersistenceContext,
  ): Repository<PageBlockOrmEntity> {
    if (context) {
      return (context as EntityManager).getRepository(PageBlockOrmEntity);
    }
    return this.repo;
  }

  async lockPageOrder(
    pageId: string,
    context: PersistenceContext,
  ): Promise<void> {
    await lockPageBlockOrder(context as EntityManager, pageId);
  }

  async lockPageOrderOfBlock(
    blockId: string,
    context: PersistenceContext,
  ): Promise<void> {
    const block = await this.resolveRepo(context).findOne({
      where: { id: blockId },
      select: { id: true, page_id: true },
      withDeleted: true,
    });
    if (block) {
      await this.lockPageOrder(block.page_id, context);
    }
  }

  async findById(
    id: string,
    context?: PersistenceContext,
  ): Promise<PageBlock | null> {
    const orm = await this.resolveRepo(context).findOne({
      where: { id },
    });
    return orm ? PageBlockMapper.toDomain(orm) : null;
  }

  async findByPageId(
    pageId: string,
    context?: PersistenceContext,
  ): Promise<PageBlock[]> {
    return this.findTree(
      this.resolveRepo(context)
        .createQueryBuilder('block')
        .where('block.page_id = :pageId', { pageId })
        .andWhere('block.row_id IS NULL'),
    );
  }

  async findByRowId(
    rowId: string,
    context?: PersistenceContext,
  ): Promise<PageBlock[]> {
    return this.findTree(
      this.resolveRepo(context)
        .createQueryBuilder('block')
        .where('block.row_id = :rowId', { rowId }),
    );
  }

  /** Active blocks, root blocks first, each level by order_index. */
  private async findTree(
    qb: SelectQueryBuilder<PageBlockOrmEntity>,
  ): Promise<PageBlock[]> {
    const orms = await qb
      .andWhere('block.deleted_at IS NULL')
      .orderBy(
        'CASE WHEN block.parent_block_id IS NULL THEN 0 ELSE 1 END',
        'ASC',
      )
      .addOrderBy('block.parent_block_id', 'ASC', 'NULLS FIRST')
      .addOrderBy('block.order_index', 'ASC')
      .addOrderBy('block.created_at', 'ASC')
      .getMany();

    return orms.map((orm) => PageBlockMapper.toDomain(orm));
  }

  /** Narrows `qb` to the active siblings under `parentBlockId` in one page or task. */
  private whereSiblings(
    qb: SelectQueryBuilder<PageBlockOrmEntity>,
    pageId: string,
    rowId: string | null,
    parentBlockId: string | null,
  ): SelectQueryBuilder<PageBlockOrmEntity> {
    qb.where('block.page_id = :pageId', { pageId }).andWhere(
      'block.deleted_at IS NULL',
    );

    if (rowId === null) {
      qb.andWhere('block.row_id IS NULL');
    } else {
      qb.andWhere('block.row_id = :rowId', { rowId });
    }

    if (parentBlockId === null) {
      qb.andWhere('block.parent_block_id IS NULL');
    } else {
      qb.andWhere('block.parent_block_id = :parentBlockId', {
        parentBlockId,
      });
    }

    return qb;
  }

  async findActiveSiblings(
    pageId: string,
    rowId: string | null,
    parentBlockId: string | null,
    context?: PersistenceContext,
  ): Promise<PageBlock[]> {
    const orms = await this.whereSiblings(
      this.resolveRepo(context).createQueryBuilder('block'),
      pageId,
      rowId,
      parentBlockId,
    )
      .orderBy('block.order_index', 'ASC')
      .addOrderBy('block.created_at', 'ASC')
      .getMany();

    return orms.map((orm) => PageBlockMapper.toDomain(orm));
  }

  async findLastSibling(
    pageId: string,
    rowId: string | null,
    parentBlockId: string | null,
    context?: PersistenceContext,
  ): Promise<PageBlock | null> {
    const orm = await this.whereSiblings(
      this.resolveRepo(context).createQueryBuilder('block'),
      pageId,
      rowId,
      parentBlockId,
    )
      .orderBy('block.order_index', 'DESC')
      .addOrderBy('block.created_at', 'DESC')
      .getOne();

    return orm ? PageBlockMapper.toDomain(orm) : null;
  }

  async findActiveChildren(
    parentBlockId: string,
    context?: PersistenceContext,
  ): Promise<PageBlock[]> {
    const orms = await this.resolveRepo(context)
      .createQueryBuilder('block')
      .where('block.parent_block_id = :parentBlockId', { parentBlockId })
      .andWhere('block.deleted_at IS NULL')
      .orderBy('block.order_index', 'ASC')
      .addOrderBy('block.created_at', 'ASC')
      .getMany();

    return orms.map((orm) => PageBlockMapper.toDomain(orm));
  }

  async countByPageId(
    pageId: string,
    context?: PersistenceContext,
  ): Promise<number> {
    return this.resolveRepo(context)
      .createQueryBuilder('block')
      .where('block.page_id = :pageId', { pageId })
      .andWhere('block.row_id IS NULL')
      .andWhere('block.deleted_at IS NULL')
      .getCount();
  }

  async findDeletedById(
    id: string,
    context?: PersistenceContext,
  ): Promise<PageBlock | null> {
    const orm = await this.resolveRepo(context).findOne({
      where: { id },
      withDeleted: true,
    });

    return orm && orm.deleted_at !== null
      ? PageBlockMapper.toDomain(orm)
      : null;
  }

  async findDeletedByWorkspace(
    workspaceId: string,
    pageId?: string,
    context?: PersistenceContext,
  ): Promise<PageBlock[]> {
    const qb = this.resolveRepo(context)
      .createQueryBuilder('block')
      .withDeleted()
      .innerJoin('block.page', 'page')
      .where('page.workspace_id = :workspaceId', { workspaceId })
      .andWhere('block.deleted_at IS NOT NULL');

    if (pageId) {
      qb.andWhere('block.page_id = :pageId', { pageId });
    }
    qb.orderBy('block.deleted_at', 'DESC');
    const orms = await qb.getMany();
    return orms.map((orm) => PageBlockMapper.toDomain(orm));
  }

  async findDatabaseViewBlocksByPageIds(
    pageIds: string[],
    context?: PersistenceContext,
  ): Promise<PageBlock[]> {
    if (pageIds.length === 0) {
      return [];
    }

    const orms = await this.resolveRepo(context)
      .createQueryBuilder('block')
      .withDeleted()
      .where('block.page_id IN (:...pageIds)', { pageIds })
      .andWhere('block.type = :type', { type: PageBlockType.DATABASE_VIEW })
      .orderBy('block.deleted_at', 'DESC', 'NULLS FIRST')
      .getMany();

    return orms.map((orm) => PageBlockMapper.toDomain(orm));
  }

  async deletePermanently(
    ids: string[],
    context?: PersistenceContext,
  ): Promise<void> {
    if (ids.length === 0) {
      return;
    }

    await this.resolveRepo(context).delete(ids);
  }

  async save(
    pageBlock: PageBlock,
    context?: PersistenceContext,
  ): Promise<PageBlock> {
    const orm = PageBlockMapper.toOrm(pageBlock);
    const saved = await this.resolveRepo(context).save(orm);
    return PageBlockMapper.toDomain(saved);
  }

  async saveMany(
    pageBlocks: PageBlock[],
    context?: PersistenceContext,
  ): Promise<PageBlock[]> {
    if (pageBlocks.length === 0) return [];
    const orms = pageBlocks.map((pageBlock) =>
      PageBlockMapper.toOrm(pageBlock),
    );
    const saved = await this.resolveRepo(context).save(orms);
    return saved.map((orm) => PageBlockMapper.toDomain(orm));
  }
  async shiftSiblingOrderIndexes(
    pageId: string,
    rowId: string | null,
    parentBlockId: string | null,
    fromOrderIndex: number,
    context?: PersistenceContext,
  ): Promise<void> {
    const repo = this.resolveRepo(context);
    const siblingsFrom = (orderIndex: number) => ({
      page_id: pageId,
      row_id: rowId ?? IsNull(),
      parent_block_id: parentBlockId ?? IsNull(),
      deleted_at: IsNull(),
      order_index: MoreThanOrEqual(orderIndex),
    });

    await repo.update(siblingsFrom(fromOrderIndex), {
      order_index: () => `order_index + ${SHIFT_PARKING_OFFSET}`,
    });
    await repo.update(siblingsFrom(fromOrderIndex + SHIFT_PARKING_OFFSET), {
      order_index: () => `order_index - ${SHIFT_PARKING_OFFSET - 1}`,
    });
  }
}
