import { PageBlockType } from 'src/shared/domain/page-block-type.enum';

import {
  buildPageMarkdown,
  type ExportBlock,
  type PageMarkdownOptions,
} from './page-markdown';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const DB_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';

let order = 0;
function block(
  type: `${PageBlockType}`,
  content: Record<string, unknown> = {},
  extra: Partial<ExportBlock> = {},
): ExportBlock {
  order += 1;
  return {
    id: `b${order}`,
    parentBlockId: null,
    type: type as PageBlockType,
    orderIndex: order,
    content,
    dataConfig: null,
    styleConfig: null,
    ...extra,
  };
}

const options: PageMarkdownOptions = {
  pageLink: (id) =>
    id === PAGE_ID ? { label: 'Roadmap', path: 'Roadmap (v2).md' } : null,
  databaseLink: (id) =>
    id === DB_ID ? { label: 'Tasks', path: '../databases/Tasks.csv' } : null,
  attachmentPath: (id) => (id === 'att-1' ? '../files/att-1-photo.png' : null),
};

function render(blocks: ExportBlock[]): string {
  return buildPageMarkdown('Trang', blocks, options);
}

describe('buildPageMarkdown', () => {
  beforeEach(() => {
    order = 0;
  });

  it('renders title only for an empty page and Untitled for a blank title', () => {
    expect(buildPageMarkdown('  ', [], options)).toBe('# Untitled\n');
  });

  it('renders headings, quotes, dividers and escapes block markers in text', () => {
    expect(
      render([
        block('HEADER', { text: 'Mục tiêu' }, { styleConfig: { level: 2 } }),
        block('TEXT', { text: '# not a heading\nline two' }),
        block('QUOTE', { text: 'trích' }),
        block('DIVIDER'),
        block('TEXT', { text: '   ' }),
      ]),
    ).toBe(
      '# Trang\n\n### Mục tiêu\n\n\\# not a heading  \nline two\n\n> trích\n\n---\n',
    );
  });

  it('keeps list items together, numbers them and indents children', () => {
    const parent = block('NUMBERED_LIST', { text: 'một' });
    const result = render([
      parent,
      block('NUMBERED_LIST', { text: 'hai' }),
      block('TODO', { text: 'xong', checked: true }),
      block('BULLETED_LIST', { text: 'con' }, { parentBlockId: parent.id }),
    ]);

    expect(result).toBe('# Trang\n\n1. một\n\n   - con\n2. hai\n- [x] xong\n');
  });

  it('converts mentions to text and relative links', () => {
    const result = render([
      block('TEXT', {
        text: `@[An](user:${USER_ID}) xem @[Old](page:${PAGE_ID}) và @[DB](database:${DB_ID}) @[Gone](page:44444444-4444-4444-8444-444444444444)`,
      }),
    ]);

    expect(result).toContain(
      '@An xem [Roadmap](Roadmap%20%28v2%29.md) và @[Tasks](../databases/Tasks.csv) Gone',
    );
  });

  it('drops the color syntax and keeps the text', () => {
    expect(
      render([
        block('HEADER', { text: '[Users](color:blue) API' }),
        block('TEXT', { text: '[**GET**](color:green) /users/[id]' }),
        block('BULLETED_LIST', { text: '[DELETE /users/{id}](bg:red)' }),
        block('CODE', { text: '[GET](color:green)', language: 'md' }),
      ]),
    ).toBe(
      [
        '# Trang',
        '',
        '## Users API',
        '',
        '**GET** /users/[id]',
        '',
        '- DELETE /users/{id}',
        '',
        '```md',
        '[GET](color:green)',
        '```',
        '',
      ].join('\n'),
    );
  });

  it('renders code fences longer than backtick runs, callouts and tables', () => {
    const result = render([
      block('CODE', { text: 'a ``` b', language: 'ts' }),
      block('CALLOUT', { text: 'chú ý' }, { styleConfig: { tone: 'warning' } }),
      block('TABLE_SIMPLE', {
        hasHeaderRow: true,
        rows: [
          { cells: [{ text: 'A' }, { text: 'B|C' }] },
          { cells: [{ text: 'x\ny' }] },
        ],
      }),
    ]);

    expect(result).toContain('````ts\na ``` b\n````');
    expect(result).toContain('> ⚠️ chú ý');
    expect(result).toContain('| A | B\\|C |\n| --- | --- |\n| x<br>y |  |');
  });

  it('links uploaded files inside the zip and falls back for missing ones', () => {
    const result = render([
      block('IMAGE', { attachmentId: 'att-1', fileName: 'photo.png' }),
      block('FILE', { attachmentId: 'att-9', fileName: 'big.zip' }),
      block('IMAGE', { url: 'https://example.com/a.png', caption: 'web' }),
    ]);

    expect(result).toContain('![photo.png](../files/att-1-photo.png)');
    expect(result).toContain('[File: big.zip]');
    expect(result).toContain('![web](https://example.com/a.png)');
  });

  it('points database views to their CSV and renders column children', () => {
    const view = block(
      'DATABASE_VIEW',
      {},
      { dataConfig: { database_id: DB_ID } },
    );
    const column = block('COLUMN_LIST');
    const result = render([
      column,
      view,
      block('TEXT', { text: 'trong cột' }, { parentBlockId: column.id }),
      block('DATABASE_VIEW', {}, { dataConfig: { database_id: 'missing' } }),
    ]);

    expect(result).toBe(
      '# Trang\n\n**[Tasks](../databases/Tasks.csv)** (CSV)\n\ntrong cột\n\n**Database**\n',
    );
  });
});
