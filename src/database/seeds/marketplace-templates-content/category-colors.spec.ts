import { BLOCK_COLORS } from '../../../shared/domain/block-colors';
import { PageBlockType } from '../../../shared/domain/page-block-type.enum';
import { MARKETPLACE_TEMPLATES } from '../marketplace-templates.definitions';
import type { MarketplaceTemplateDefinition } from './blocks';
import { applyCategoryColors, CATEGORY_COLORS } from './category-colors';
import { page } from './compact';

type Blocks = MarketplaceTemplateDefinition['blocks'];

const textOf = ({ content }: Blocks[number]) =>
  (content as { text?: string } | null | undefined)?.text;

const childrenOf = (blocks: Blocks, parentSourceId: string | null) =>
  blocks
    .filter((block) => (block.parentSourceId ?? null) === parentSourceId)
    .sort((a, b) => a.orderIndex - b.orderIndex);

function outline(
  blocks: Blocks,
  parentSourceId: string | null = null,
): unknown[] {
  return childrenOf(blocks, parentSourceId).map((block) => {
    const text = textOf(block);
    const children = outline(blocks, block.sourceId);
    return [
      block.type,
      ...(text ? [text] : []),
      ...[
        block.styleConfig?.text_color,
        block.styleConfig?.background_color,
      ].filter(Boolean),
      ...(children.length > 0 ? [children] : []),
    ];
  });
}

function readingOrder(
  blocks: Blocks,
  parentSourceId: string | null = null,
): string[] {
  return childrenOf(blocks, parentSourceId).flatMap((block) => [
    ...(block.type === PageBlockType.SECTION ? [] : [block.sourceId]),
    ...readingOrder(blocks, block.sourceId),
  ]);
}

const color = (source: string, categorySlug = 'health-fitness') =>
  outline(
    applyCategoryColors({
      key: 'sample',
      name: 'Sample',
      description: '',
      icon: '',
      categorySlug,
      blocks: page(source),
      database: null,
    }).blocks,
  );

describe('applyCategoryColors', () => {
  it('puts each part in a region of its heading color, taking turns', () => {
    expect(
      color(`
! Welcome
Before the first part
## Morning
- Sleep
+ More
  ## Inside a toggle
  Nested
## Evening
- Good thing
## Week
! Inside a region
`),
    ).toEqual([
      ['CALLOUT', 'Welcome', 'purple'],
      ['TEXT', 'Before the first part'],
      ['HEADER', 'Morning', 'green'],
      [
        'SECTION',
        'green',
        [
          ['BULLETED_LIST', 'Sleep'],
          [
            'TOGGLE',
            'More',
            [
              ['HEADER', 'Inside a toggle'],
              ['TEXT', 'Nested'],
            ],
          ],
        ],
      ],
      ['HEADER', 'Evening', 'purple'],
      ['SECTION', 'purple', [['BULLETED_LIST', 'Good thing']]],
      ['HEADER', 'Week', 'green'],
      ['SECTION', 'green', [['CALLOUT', 'Inside a region']]],
    ]);
  });

  it('ends a region at a divider and leaves what follows on the page', () => {
    expect(
      color(`
## Morning
- Sleep
---
After the line
! Note
## Evening
- Good thing
`),
    ).toEqual([
      ['HEADER', 'Morning', 'green'],
      ['SECTION', 'green', [['BULLETED_LIST', 'Sleep']]],
      ['DIVIDER'],
      ['TEXT', 'After the line'],
      ['CALLOUT', 'Note', 'purple'],
      ['HEADER', 'Evening', 'purple'],
      ['SECTION', 'purple', [['BULLETED_LIST', 'Good thing']]],
    ]);
  });

  it('makes no region for a heading without content', () => {
    expect(
      color(`
## First
## Second
---
## Last
`),
    ).toEqual([
      ['HEADER', 'First', 'green'],
      ['HEADER', 'Second', 'purple'],
      ['DIVIDER'],
      ['HEADER', 'Last', 'green'],
    ]);
  });
});

describe('marketplace template colors', () => {
  it('has two different palette colors for every category in use', () => {
    const slugs = new Set(
      MARKETPLACE_TEMPLATES.map(({ categorySlug }) => categorySlug),
    );
    expect(Object.keys(CATEGORY_COLORS).sort()).toEqual([...slugs].sort());
    for (const [main, accent] of Object.values(CATEGORY_COLORS)) {
      expect(BLOCK_COLORS).toContain(main);
      expect(BLOCK_COLORS).toContain(accent);
      expect(main).not.toBe(accent);
    }
  });

  it.each(MARKETPLACE_TEMPLATES.map(({ name, blocks }) => [name, blocks]))(
    'keeps the content of %s in order inside valid regions',
    (_name, blocks) => {
      const regions = blocks.filter(
        ({ type }) => type === PageBlockType.SECTION,
      );
      expect(regions.length).toBeGreaterThanOrEqual(3);
      for (const { type, styleConfig } of blocks) {
        if (type === PageBlockType.HEADER) expect(styleConfig?.level).toBe(2);
      }
      expect(readingOrder(blocks)).toEqual(
        Array.from(
          { length: blocks.length - regions.length },
          (_, index) => `block-${index}`,
        ),
      );
      for (const region of regions) {
        expect(region.parentSourceId).toBeNull();
        expect(childrenOf(blocks, region.sourceId)).not.toHaveLength(0);
      }
      for (const parentSourceId of [
        null,
        ...blocks.map(({ sourceId }) => sourceId),
      ]) {
        const siblings = childrenOf(blocks, parentSourceId);
        expect(siblings.map(({ orderIndex }) => orderIndex)).toEqual(
          siblings.map((_, index) => index),
        );
      }
    },
  );

  it('colors Wellbeing Journal green and purple', () => {
    const { blocks } = MARKETPLACE_TEMPLATES.find(
      ({ key }) => key === 'wellbeing-journal',
    )!;
    expect(outline(blocks).slice(0, 5)).toEqual([
      ['CALLOUT', expect.any(String), 'purple'],
      ['HEADER', 'Morning', 'green'],
      ['SECTION', 'green', expect.any(Array)],
      ['HEADER', 'Evening', 'purple'],
      ['SECTION', 'purple', expect.any(Array)],
    ]);
  });
});
