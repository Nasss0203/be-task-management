import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';

import { activeTransactionManager } from 'src/common/helper/unit-work.typeorm';
import {
  ResourceAuthorizationContext,
  ResourceAuthorizationReader,
} from 'src/modules/permission/application/ports/resource-authorization-reader.port';

import { PageBlockOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-block.orm-entity';
import { PageOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page.orm-entity';

@Injectable()
export class TypeOrmResourceAuthorizationReader implements ResourceAuthorizationReader {
  constructor(
    @InjectRepository(PageOrmEntity)
    private readonly pageRepository: Repository<PageOrmEntity>,

    @InjectRepository(PageBlockOrmEntity)
    private readonly pageBlockRepository: Repository<PageBlockOrmEntity>,
  ) {}

  async findPageContext(
    pageId: string,
  ): Promise<ResourceAuthorizationContext | null> {
    const page = await (
      activeTransactionManager()?.getRepository(PageOrmEntity) ??
      this.pageRepository
    )
      .createQueryBuilder('page')
      .innerJoin('page.workspace', 'workspace', 'workspace.deleted_at IS NULL')
      .select([
        'page.id',
        'page.workspace_id',
        'page.teamspace_id',
        'page.lockedAt',
      ])
      .where('page.id = :pageId', { pageId })
      .andWhere('page.deleted_at IS NULL')
      .getOne();

    if (!page) {
      return null;
    }

    return {
      pageId: page.id,
      workspaceId: page.workspace_id,
      teamspaceId: page.teamspace_id,
      isLocked: page.lockedAt !== null,
    };
  }

  async findPageBlockContext(
    blockId: string,
  ): Promise<ResourceAuthorizationContext | null> {
    const block = await (
      activeTransactionManager()?.getRepository(PageBlockOrmEntity) ??
      this.pageBlockRepository
    ).findOne({
      where: {
        id: blockId,
        deleted_at: IsNull(),
      },
      select: {
        id: true,
        page_id: true,
      },
    });

    if (!block) {
      return null;
    }

    return this.findPageContext(block.page_id);
  }
}
