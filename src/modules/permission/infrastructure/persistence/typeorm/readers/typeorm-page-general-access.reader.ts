import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { activeTransactionManager } from 'src/common/helper/unit-work.typeorm';
import type {
  PageGeneralAccessContext,
  PageGeneralAccessReader,
} from '../../../../application/ports/page-general-access-reader.port';

interface PageGeneralAccessRow {
  workspaceAccessLevel: PageGeneralAccessContext['workspaceAccessLevel'];

  linkAccessLevel: PageGeneralAccessContext['linkAccessLevel'];
}

@Injectable()
export class TypeOrmPageGeneralAccessReader implements PageGeneralAccessReader {
  constructor(private readonly dataSource: DataSource) {}

  async findByPageId(pageId: string): Promise<PageGeneralAccessContext | null> {
    const rows = await (activeTransactionManager() ?? this.dataSource).query<
      PageGeneralAccessRow[]
    >(
      `
        WITH RECURSIVE page_ancestors AS (
          SELECT
            id,
            parent_page_id,
            0 AS depth
          FROM pages
          WHERE id = $1
            AND deleted_at IS NULL

          UNION ALL

          SELECT
            parent.id,
            parent.parent_page_id,
            child.depth + 1
          FROM pages parent

          INNER JOIN page_ancestors child
            ON parent.id = child.parent_page_id

          WHERE parent.deleted_at IS NULL
        )

        SELECT
          setting.workspace_access_level
            AS "workspaceAccessLevel",

          setting.link_access_level
            AS "linkAccessLevel"

        FROM page_ancestors ancestor

        INNER JOIN page_share_settings setting
          ON setting.page_id = ancestor.id

        ORDER BY ancestor.depth ASC

        LIMIT 1
        `,
      [pageId],
    );

    return rows[0] ?? null;
  }
}
