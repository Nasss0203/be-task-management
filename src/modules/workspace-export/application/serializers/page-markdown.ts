import { stripInlineColors } from 'src/shared/domain/inline-colors';
import { PageBlockType } from 'src/shared/domain/page-block-type.enum';

export type ExportBlock = {
  id: string;
  parentBlockId: string | null;
  type: PageBlockType;
  orderIndex: number;
  content: Record<string, unknown> | null;
  dataConfig: Record<string, unknown> | null;
  styleConfig: Record<string, unknown> | null;
};

export type ExportBlockNode = ExportBlock & {
  children: ExportBlockNode[];
  listNumber?: number;
};

export type ExportLink = { label: string; path: string };

export type PageMarkdownOptions = {
  pageLink: (pageId: string) => ExportLink | null;
  databaseLink: (databaseId: string) => ExportLink | null;
  attachmentPath: (attachmentId: string) => string | null;
};

const USER_MENTION = /@\[([^\]\n]{1,100})\]\(user:[0-9a-f-]{36}\)/gi;
const PAGE_MENTION = /@\[([^\]\n]{1,100})\]\(page:([0-9a-f-]{36})\)/gi;
const DATABASE_MENTION = /@\[[^\]\n]{1,100}\]\(database:([0-9a-f-]{36})\)/gi;
const BLOCK_MARKER = /^(#{1,6}\s|[-+*]\s|>|\d+[.)]\s|-{3,}\s*$|```)/;
const LIST_TYPES = new Set<PageBlockType>([
  PageBlockType.BULLETED_LIST,
  PageBlockType.NUMBERED_LIST,
  PageBlockType.TODO,
  PageBlockType.TOGGLE,
]);
const LINK_TYPES = new Set<PageBlockType>([
  PageBlockType.BOOKMARK,
  PageBlockType.EMBED,
  PageBlockType.FIGMA,
  PageBlockType.GITHUB_GIST,
  PageBlockType.GOOGLE_MAPS,
  PageBlockType.TWEET,
]);
const SKIPPED_WHEN_EMPTY = new Set<PageBlockType>([
  PageBlockType.TEXT,
  PageBlockType.HEADER,
  PageBlockType.QUOTE,
  PageBlockType.CALLOUT,
  ...LIST_TYPES,
]);
const CONTAINER_TYPES = new Set<PageBlockType>([
  PageBlockType.COLUMN_LIST,
  PageBlockType.COLUMN,
  PageBlockType.SECTION,
]);
const CALLOUT_ICONS: Record<string, string> = {
  default: '💡',
  info: 'ℹ️',
  success: '✅',
  warning: '⚠️',
  danger: '🚫',
};

export function buildBlockTree(blocks: ExportBlock[]): ExportBlockNode[] {
  const nodes = new Map<string, ExportBlockNode>(
    blocks.map((block) => [block.id, { ...block, children: [] }]),
  );
  const roots: ExportBlockNode[] = [];

  for (const node of nodes.values()) {
    const parent = node.parentBlockId ? nodes.get(node.parentBlockId) : null;
    (parent ? parent.children : roots).push(node);
  }

  const sort = (list: ExportBlockNode[]) => {
    list.sort((a, b) => a.orderIndex - b.orderIndex);
    let current = 0;

    for (const node of list) {
      current = node.type === PageBlockType.NUMBERED_LIST ? current + 1 : 0;
      if (current > 0) node.listNumber = current;
      sort(node.children);
    }
  };

  sort(roots);

  return roots;
}

function readString(block: ExportBlockNode, key: string): string {
  const value = block.content?.[key];
  return typeof value === 'string' ? value : '';
}

function encodePath(path: string): string {
  return encodeURI(path).replace(/\(/g, '%28').replace(/\)/g, '%29');
}

function markdownLink({ label, path }: ExportLink): string {
  return `[${label}](${encodePath(path)})`;
}

function convertInline(text: string, options: PageMarkdownOptions): string {
  return stripInlineColors(text)
    .replace(USER_MENTION, (_, name: string) => `@${name}`)
    .replace(PAGE_MENTION, (_, label: string, pageId: string) => {
      const link = options.pageLink(pageId.toLowerCase());
      return link ? markdownLink(link) : label;
    })
    .replace(DATABASE_MENTION, (_, databaseId: string) => {
      const link = options.databaseLink(databaseId.toLowerCase());
      return link ? `@${markdownLink(link)}` : '@Database';
    });
}

function escapeBlockMarker(line: string): string {
  return BLOCK_MARKER.test(line) ? `\\${line}` : line;
}

function paragraph(text: string, options: PageMarkdownOptions): string[] {
  const lines = convertInline(text, options).split('\n').map(escapeBlockMarker);
  return lines.map((line, index) =>
    index < lines.length - 1 ? `${line}  ` : line,
  );
}

function codeFence(code: string, language: string): string[] {
  const runs: string[] = code.match(/`+/g) ?? [];
  const longestRun = Math.max(0, ...runs.map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longestRun + 1));
  return [`${fence}${language}`, ...code.split('\n'), fence];
}

function tableCell(text: string, options: PageMarkdownOptions): string {
  return convertInline(text, options)
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>');
}

function table(block: ExportBlockNode, options: PageMarkdownOptions): string[] {
  const rawRows = block.content?.rows;
  const rows: unknown[] = Array.isArray(rawRows) ? (rawRows as unknown[]) : [];
  const cells = rows.map((row) => {
    const rowCells = (row as { cells?: unknown } | null)?.cells;
    return Array.isArray(rowCells)
      ? rowCells.map((cell) => {
          const text = (cell as { text?: unknown } | null)?.text;
          return tableCell(
            typeof text === 'string' || typeof text === 'number'
              ? String(text)
              : '',
            options,
          );
        })
      : [];
  });
  const columnCount = Math.max(0, ...cells.map((row) => row.length));
  if (columnCount === 0) return [];

  const pad = (row: string[]) => [
    ...row,
    ...Array<string>(columnCount - row.length).fill(''),
  ];
  const line = (row: string[]) => `| ${pad(row).join(' | ')} |`;
  const hasHeaderRow = block.content?.hasHeaderRow === true;
  const header = hasHeaderRow ? cells[0] : [];
  const body = hasHeaderRow ? cells.slice(1) : cells;

  return [line(header), `|${' --- |'.repeat(columnCount)}`, ...body.map(line)];
}

function media(
  block: ExportBlockNode,
  label: string,
  options: PageMarkdownOptions,
): string[] {
  const url = readString(block, 'url');
  const attachmentId = readString(block, 'attachmentId');
  const caption = convertInline(readString(block, 'caption'), options);

  if (url && !attachmentId) {
    return block.type === PageBlockType.IMAGE
      ? [`![${caption}](${url})`]
      : [`[${caption || url}](${url})`];
  }

  const name = readString(block, 'fileName') || caption;
  const path = attachmentId ? options.attachmentPath(attachmentId) : null;

  if (path) {
    const text = `${label}: ${name || 'đã upload'}`;
    return block.type === PageBlockType.IMAGE
      ? [`![${caption || name}](${encodePath(path)})`]
      : [markdownLink({ label: text, path })];
  }

  return name || attachmentId ? [`[${label}: ${name || 'đã upload'}]`] : [];
}

function listMarker(block: ExportBlockNode): string {
  if (block.type === PageBlockType.NUMBERED_LIST) {
    return `${block.listNumber ?? 1}. `;
  }
  if (block.type === PageBlockType.TODO) {
    return block.content?.checked === true ? '- [x] ' : '- [ ] ';
  }
  return '- ';
}

function indentLines(lines: string[], indent: string): string[] {
  return lines.map((line) => (line ? `${indent}${line}` : line));
}

function renderListItem(
  block: ExportBlockNode,
  options: PageMarkdownOptions,
): string[] {
  const marker = listMarker(block);
  const indent = ' '.repeat(marker.length);
  const [first = '', ...rest] = paragraph(readString(block, 'text'), options);
  const children = renderBlocks(block.children, options);

  return [
    `${marker}${first}`,
    ...indentLines(rest, indent),
    ...(children.length > 0 ? ['', ...indentLines(children, indent)] : []),
  ];
}

function calloutIcon(block: ExportBlockNode): string {
  const tone = block.styleConfig?.tone;
  return (
    readString(block, 'icon') ||
    (typeof tone === 'string' && CALLOUT_ICONS[tone]) ||
    CALLOUT_ICONS.default
  );
}

function renderBlock(
  block: ExportBlockNode,
  options: PageMarkdownOptions,
): string[] {
  const text = readString(block, 'text');

  if (
    SKIPPED_WHEN_EMPTY.has(block.type) &&
    !text.trim() &&
    block.children.length === 0
  ) {
    return [];
  }

  switch (block.type) {
    case PageBlockType.TEXT:
      return paragraph(text, options);

    case PageBlockType.HEADER: {
      const raw = block.styleConfig?.level;
      const level = raw === 2 ? 2 : raw === 3 ? 3 : 1;
      return [
        `${'#'.repeat(level + 1)} ${convertInline(text, options).replace(/\n/g, ' ')}`,
      ];
    }

    case PageBlockType.QUOTE:
      return paragraph(text, options).map((line) => `> ${line}`);

    case PageBlockType.CALLOUT:
      return [
        ...paragraph(`${calloutIcon(block)} ${text}`, options).map(
          (line) => `> ${line}`,
        ),
        ...renderBlocks(block.children, options).map((line) =>
          line ? `> ${line}` : '>',
        ),
      ];

    case PageBlockType.DIVIDER:
      return ['---'];

    case PageBlockType.CODE:
      return codeFence(text, readString(block, 'language'));

    case PageBlockType.MERMAID:
      return codeFence(text, 'mermaid');

    case PageBlockType.TABLE_SIMPLE:
      return table(block, options);

    case PageBlockType.IMAGE:
      return media(block, 'Ảnh', options);

    case PageBlockType.VIDEO:
      return media(block, 'Video', options);

    case PageBlockType.AUDIO:
      return media(block, 'Âm thanh', options);

    case PageBlockType.FILE:
      return media(block, 'File', options);

    case PageBlockType.DATABASE_VIEW: {
      const databaseId = block.dataConfig?.database_id;
      const link =
        typeof databaseId === 'string'
          ? options.databaseLink(databaseId.toLowerCase())
          : null;
      return [link ? `**${markdownLink(link)}** (CSV)` : '**Database**'];
    }

    default:
      if (LIST_TYPES.has(block.type)) return renderListItem(block, options);
      if (LINK_TYPES.has(block.type)) {
        const url = readString(block, 'url');
        return url ? [`[${url}](${url})`] : [];
      }
      if (CONTAINER_TYPES.has(block.type)) {
        return renderBlocks(block.children, options);
      }
      return [];
  }
}

function renderBlocks(
  blocks: ExportBlockNode[],
  options: PageMarkdownOptions,
): string[] {
  const lines: string[] = [];
  let previous: ExportBlockNode | null = null;

  for (const block of blocks) {
    const rendered = renderBlock(block, options);
    if (rendered.length === 0) continue;

    const continuesList =
      previous !== null &&
      LIST_TYPES.has(previous.type) &&
      LIST_TYPES.has(block.type);
    if (lines.length > 0 && !continuesList) lines.push('');

    lines.push(...rendered);
    previous = block;
  }

  return lines;
}

export function buildPageMarkdown(
  title: string,
  blocks: ExportBlock[],
  options: PageMarkdownOptions,
): string {
  const body = renderBlocks(buildBlockTree(blocks), options);
  const heading = `# ${title.trim() || 'Untitled'}`;
  return `${[heading, ...(body.length > 0 ? ['', ...body] : [])].join('\n')}\n`;
}
