import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { PropertyType } from 'src/modules/database/domain/enums/property-type.enum';
import { AttachmentProvider } from 'src/modules/attachment/domain/enums/attachment-provider.enum';
import { PageBlockType } from 'src/shared/domain/page-block-type.enum';

import type {
  ExportAttachment,
  ExportDatabase,
  WorkspaceExportSource,
} from '../../../../application/ports/workspace-export-source.port';
import type { ExportRow } from '../../../../application/serializers/database-csv';
import type { ExportBlock } from '../../../../application/serializers/page-markdown';

type BlockRow = {
  id: string;
  parent_block_id: string | null;
  type: string;
  order_index: number;
  content: Record<string, unknown> | null;
  data_config: Record<string, unknown> | null;
  style_config: Record<string, unknown> | null;
};

type PropertyRow = {
  database_id: string;
  page_id: string;
  database_name: string;
  property_id: string | null;
  property_name: string | null;
  property_type: PropertyType | null;
  option_id: string | null;
  option_name: string | null;
};

@Injectable()
export class SqlWorkspaceExportSource implements WorkspaceExportSource {
  constructor(private readonly dataSource: DataSource) {}

  async findActiveWorkspaceName(workspaceId: string): Promise<string | null> {
    const rows: { name: string }[] = await this.dataSource.query(
      `SELECT name FROM workspaces WHERE id = $1 AND deleted_at IS NULL`,
      [workspaceId],
    );
    return rows[0]?.name ?? null;
  }

  async findUserName(userId: string): Promise<string | null> {
    const rows: { name: string | null }[] = await this.dataSource.query(
      `SELECT COALESCE(p.full_name, p.display_name, u.email) AS name
       FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [userId],
    );
    return rows[0]?.name ?? null;
  }

  async findWorkspacePeople(workspaceId: string): Promise<Map<string, string>> {
    const rows: { user_id: string; full_name: string | null }[] =
      await this.dataSource.query(
        `SELECT wm.user_id, p.full_name
         FROM workspace_members wm
         LEFT JOIN user_profiles p ON p.user_id = wm.user_id
         WHERE wm.workspace_id = $1`,
        [workspaceId],
      );
    return new Map(
      rows
        .filter((row) => row.full_name)
        .map((row) => [row.user_id, row.full_name as string]),
    );
  }

  async findPageBlocks(pageId: string): Promise<ExportBlock[]> {
    const rows: BlockRow[] = await this.dataSource.query(
      `SELECT id, parent_block_id, type, order_index, content, data_config, style_config
       FROM page_blocks
       WHERE page_id = $1 AND deleted_at IS NULL AND row_id IS NULL`,
      [pageId],
    );
    return rows.map((row) => ({
      id: row.id,
      parentBlockId: row.parent_block_id,
      type: row.type as PageBlockType,
      orderIndex: Number(row.order_index),
      content: row.content,
      dataConfig: row.data_config,
      styleConfig: row.style_config,
    }));
  }

  async findDatabases(pageIds: string[]): Promise<ExportDatabase[]> {
    if (pageIds.length === 0) return [];

    const rows: PropertyRow[] = await this.dataSource.query(
      `SELECT d.id AS database_id, d.page_id, d.name AS database_name,
              p.id AS property_id, p.name AS property_name, p.type AS property_type,
              o.id AS option_id, o.name AS option_name
       FROM databases d
       LEFT JOIN database_properties p ON p.database_id = d.id
       LEFT JOIN database_property_options o ON o.property_id = p.id
       WHERE d.page_id = ANY($1::uuid[])
       ORDER BY d.id, p.position ASC, p.id ASC, o.position ASC, o.id ASC`,
      [pageIds],
    );

    const databases = new Map<string, ExportDatabase>();

    for (const row of rows) {
      let database = databases.get(row.database_id);
      if (!database) {
        database = {
          id: row.database_id,
          pageId: row.page_id,
          name: row.database_name,
          properties: [],
        };
        databases.set(row.database_id, database);
      }

      if (!row.property_id) continue;

      let property = database.properties.find((p) => p.id === row.property_id);
      if (!property) {
        property = {
          id: row.property_id,
          name: row.property_name ?? '',
          type: row.property_type as PropertyType,
          options: [],
        };
        database.properties.push(property);
      }

      if (row.option_id) {
        property.options.push({
          id: row.option_id,
          name: row.option_name ?? '',
        });
      }
    }

    return [...databases.values()];
  }

  async countRows(databaseIds: string[]): Promise<number> {
    if (databaseIds.length === 0) return 0;

    const rows: { count: string }[] = await this.dataSource.query(
      `SELECT count(*) AS count FROM database_rows WHERE database_id = ANY($1::uuid[])`,
      [databaseIds],
    );
    return Number(rows[0]?.count ?? 0);
  }

  async findRows(databaseId: string): Promise<ExportRow[]> {
    const rows: { id: string; property_id: string | null; value: unknown }[] =
      await this.dataSource.query(
        `SELECT r.id, v.property_id, v.value
         FROM database_rows r
         LEFT JOIN database_row_values v ON v.row_id = r.id
         WHERE r.database_id = $1
         ORDER BY r.position ASC, r.created_at ASC, r.id ASC`,
        [databaseId],
      );

    const result = new Map<string, ExportRow>();

    for (const row of rows) {
      let exportRow = result.get(row.id);
      if (!exportRow) {
        exportRow = { id: row.id, values: new Map() };
        result.set(row.id, exportRow);
      }
      if (row.property_id) exportRow.values.set(row.property_id, row.value);
    }

    return [...result.values()];
  }

  async findAttachments(pageIds: string[]): Promise<ExportAttachment[]> {
    if (pageIds.length === 0) return [];

    const rows: {
      id: string;
      file_name: string;
      size: string;
      provider: string;
      storage_key: string | null;
    }[] = await this.dataSource.query(
      `SELECT a.id, a.file_name, a.size, a.provider, a.storage_key
       FROM attachments a
       JOIN page_blocks b ON b.id = a.page_block_id
       WHERE b.page_id = ANY($1::uuid[])
         AND b.deleted_at IS NULL
         AND b.row_id IS NULL
         AND a.status = 'READY'
       ORDER BY a.created_at ASC, a.id ASC`,
      [pageIds],
    );

    return rows.map((row) => ({
      id: row.id,
      fileName: row.file_name,
      size: Number(row.size),
      provider: row.provider as AttachmentProvider,
      storageKey: row.storage_key,
    }));
  }
}
