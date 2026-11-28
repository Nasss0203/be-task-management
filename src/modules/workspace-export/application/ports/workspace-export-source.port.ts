import type { AttachmentProvider } from 'src/modules/attachment/domain/enums/attachment-provider.enum';

import type { ExportBlock } from '../serializers/page-markdown';
import type { ExportProperty, ExportRow } from '../serializers/database-csv';

export type ExportDatabase = {
  id: string;
  pageId: string;
  name: string;
  properties: ExportProperty[];
};

export type ExportAttachment = {
  id: string;
  fileName: string;
  size: number;
  provider: AttachmentProvider;
  storageKey: string | null;
};

export interface WorkspaceExportSource {
  findActiveWorkspaceName(workspaceId: string): Promise<string | null>;

  findUserName(userId: string): Promise<string | null>;

  findWorkspacePeople(workspaceId: string): Promise<Map<string, string>>;

  findPageBlocks(pageId: string): Promise<ExportBlock[]>;

  findDatabases(pageIds: string[]): Promise<ExportDatabase[]>;

  countRows(databaseIds: string[]): Promise<number>;

  findRows(databaseId: string): Promise<ExportRow[]>;

  findAttachments(pageIds: string[]): Promise<ExportAttachment[]>;
}
