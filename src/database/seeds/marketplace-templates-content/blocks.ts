import type {
  CreatePageBlockSnapshotInput,
  PresetDatabaseDefinition,
} from '../../../modules/content/application/ports/content-page-provisioning.port';
import type { PageBlockJson } from '../../../shared/domain/page-block.types';
import { PageBlockType } from '../../../shared/domain/page-block-type.enum';

export interface MarketplaceTemplateDefinition {
  key: string;
  name: string;
  description: string;
  icon: string;
  categorySlug: string;
  blocks: CreatePageBlockSnapshotInput[];
  database: PresetDatabaseDefinition | null;
}

export interface BlockSpec {
  type: PageBlockType;
  content?: PageBlockJson;
  styleConfig?: CreatePageBlockSnapshotInput['styleConfig'];
  children?: BlockSpec[];
}

const textBlock = (type: PageBlockType, value: string): BlockSpec => ({
  type,
  content: { text: value },
});

export const heading = (value: string): BlockSpec => ({
  type: PageBlockType.HEADER,
  content: { text: value },
  styleConfig: { level: 2 },
});
export const text = (value: string) => textBlock(PageBlockType.TEXT, value);
export const quote = (value: string) => textBlock(PageBlockType.QUOTE, value);
export const bullets = (...items: string[]) =>
  items.map((item) => textBlock(PageBlockType.BULLETED_LIST, item));
export const steps = (...items: string[]) =>
  items.map((item) => textBlock(PageBlockType.NUMBERED_LIST, item));
export const todos = (...items: string[]): BlockSpec[] =>
  items.map((item) => ({
    type: PageBlockType.TODO,
    content: { text: item, checked: false },
  }));
export const callout = (value: string, icon = '💡'): BlockSpec => ({
  type: PageBlockType.CALLOUT,
  content: { text: value, icon },
  styleConfig: { tone: 'default' },
});
export const divider = (): BlockSpec => ({ type: PageBlockType.DIVIDER });
export const toggle = (title: string, ...children: BlockSpec[]): BlockSpec => ({
  type: PageBlockType.TOGGLE,
  content: { text: title },
  children,
});
export const table = (...rows: string[][]): BlockSpec => ({
  type: PageBlockType.TABLE_SIMPLE,
  content: {
    hasHeaderRow: true,
    rows: rows.map((cells, row) => ({
      id: `row-${row}`,
      cells: cells.map((value, column) => ({
        id: `cell-${row}-${column}`,
        text: value,
      })),
    })),
  },
});

export function buildBlocks(
  specs: (BlockSpec | BlockSpec[])[],
): CreatePageBlockSnapshotInput[] {
  const result: CreatePageBlockSnapshotInput[] = [];
  const add = (items: BlockSpec[], parentSourceId: string | null) =>
    items.forEach(({ children, ...spec }, orderIndex) => {
      const sourceId = `block-${result.length}`;
      result.push({
        ...spec,
        sourceId,
        parentSourceId,
        orderIndex,
        positionX: null,
        positionY: null,
        width: null,
        height: null,
      });
      if (children) add(children, sourceId);
    });
  add(specs.flat(), null);
  return result;
}
