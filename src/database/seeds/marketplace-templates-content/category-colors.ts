import type { BLOCK_COLORS } from '../../../shared/domain/block-colors';
import { PageBlockType } from '../../../shared/domain/page-block-type.enum';
import type { MarketplaceTemplateDefinition } from './blocks';

type BlockColor = (typeof BLOCK_COLORS)[number];
type TemplateBlock = MarketplaceTemplateDefinition['blocks'][number];

export const CATEGORY_COLORS: Record<string, [BlockColor, BlockColor]> = {
  'health-fitness': ['green', 'purple'],
  education: ['blue', 'yellow'],
  esports: ['red', 'gray'],
  gaming: ['purple', 'blue'],
  business: ['brown', 'gray'],
  productivity: ['blue', 'gray'],
  finance: ['green', 'yellow'],
  design: ['pink', 'purple'],
  marketing: ['orange', 'pink'],
  personal: ['yellow', 'green'],
  'project-management': ['blue', 'purple'],
  events: ['pink', 'orange'],
  'human-resources': ['orange', 'blue'],
  'content-creation': ['purple', 'green'],
  technology: ['gray', 'blue'],
};

export function applyCategoryColors(
  definition: MarketplaceTemplateDefinition,
): MarketplaceTemplateDefinition {
  const colors = CATEGORY_COLORS[definition.categorySlug];
  const blocks: TemplateBlock[] = [];
  let rootSize = 0;
  let headingCount = 0;
  let region: { sourceId: string; color: BlockColor; size: number } | null =
    null;

  const addToRoot = (
    block: TemplateBlock,
    color?: TemplateBlock['styleConfig'],
  ) =>
    blocks.push({
      ...block,
      ...(color && { styleConfig: { ...block.styleConfig, ...color } }),
      orderIndex: rootSize++,
    });

  for (const block of definition.blocks) {
    if (block.parentSourceId) {
      blocks.push(block);
    } else if (block.type === PageBlockType.HEADER) {
      const color = colors[headingCount++ % colors.length];
      region = { sourceId: `region-${headingCount}`, color, size: 0 };
      addToRoot(block, { text_color: color });
    } else if (block.type === PageBlockType.DIVIDER) {
      region = null;
      addToRoot(block);
    } else if (region) {
      if (region.size === 0) {
        addToRoot({
          sourceId: region.sourceId,
          parentSourceId: null,
          type: PageBlockType.SECTION,
          content: {},
          styleConfig: { background_color: region.color },
          orderIndex: 0,
          positionX: null,
          positionY: null,
          width: null,
          height: null,
        });
      }
      blocks.push({
        ...block,
        parentSourceId: region.sourceId,
        orderIndex: region.size++,
      });
    } else if (block.type === PageBlockType.CALLOUT) {
      addToRoot(block, { background_color: colors[1] });
    } else {
      addToRoot(block);
    }
  }

  return { ...definition, blocks };
}
