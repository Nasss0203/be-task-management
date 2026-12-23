import { BadRequestException } from '@nestjs/common';
import { BLOCK_COLORS } from 'src/shared/domain/block-colors';
import { PageBlockType } from 'src/shared/domain/page-block-type.enum';
import {
  assertValidLayoutStyle,
  canContain,
} from './page-block-container.policy';

const { COLUMN, COLUMN_LIST, SECTION, TEXT, TOGGLE } = PageBlockType;

describe('page block nesting', () => {
  it.each([
    [null, TEXT, true],
    [null, COLUMN_LIST, true],
    [null, COLUMN, false],
    [TOGGLE, TEXT, true],
    [TOGGLE, COLUMN_LIST, true],
    [TOGGLE, COLUMN, false],
    [COLUMN_LIST, COLUMN, true],
    [COLUMN_LIST, TEXT, false],
    [COLUMN, TEXT, true],
    [COLUMN, TOGGLE, true],
    [COLUMN, COLUMN_LIST, false],
    [COLUMN, COLUMN, false],
    [TEXT, TEXT, false],
    [null, SECTION, true],
    [TOGGLE, SECTION, true],
    [COLUMN, SECTION, true],
    [SECTION, TEXT, true],
    [SECTION, TOGGLE, true],
    [SECTION, COLUMN_LIST, true],
    [SECTION, SECTION, false],
    [SECTION, COLUMN, false],
    [COLUMN_LIST, SECTION, false],
  ])('%s holds %s: %s', (parent, child, allowed) => {
    expect(canContain(parent, child)).toBe(allowed);
  });

  it('keeps a column width between 10% and 90%', () => {
    expect(() =>
      assertValidLayoutStyle(COLUMN, { width_ratio: 0.5 }),
    ).not.toThrow();
    expect(() => assertValidLayoutStyle(COLUMN, {})).not.toThrow();
    for (const ratio of [0.05, 0.95, '0.5', Number.NaN]) {
      expect(() =>
        assertValidLayoutStyle(COLUMN, { width_ratio: ratio }),
      ).toThrow(BadRequestException);
    }
    // Other blocks keep their free-form style_config.
    expect(() =>
      assertValidLayoutStyle(TEXT, { width_ratio: 5 }),
    ).not.toThrow();
  });

  it('only takes a callout tone for a section', () => {
    for (const tone of ['default', 'info', 'success', 'warning', 'danger']) {
      expect(() => assertValidLayoutStyle(SECTION, { tone })).not.toThrow();
    }
    expect(() => assertValidLayoutStyle(SECTION, {})).not.toThrow();
    for (const tone of ['purple', '', 3]) {
      expect(() => assertValidLayoutStyle(SECTION, { tone })).toThrow(
        BadRequestException,
      );
    }
  });

  it.each([TEXT, PageBlockType.HEADER, SECTION, COLUMN, PageBlockType.EMBED])(
    'only takes a palette or hex color for the text and background of %s',
    (type) => {
      for (const color of [...BLOCK_COLORS, '#1a7f5a', '#1A7F5A']) {
        expect(() =>
          assertValidLayoutStyle(type, {
            text_color: color,
            background_color: color,
          }),
        ).not.toThrow();
      }
      for (const color of [
        'violet',
        '#12',
        '#fff',
        '#gggggg',
        '#1a7f5a80',
        '#1a7f5a;',
        '#1a7f5a\n',
        'x#1a7f5a',
        'red;',
        '',
        3,
        null,
        ['#1a7f5a'],
      ]) {
        expect(() =>
          assertValidLayoutStyle(type, { text_color: color }),
        ).toThrow(BadRequestException);
        expect(() =>
          assertValidLayoutStyle(type, { background_color: color }),
        ).toThrow(BadRequestException);
      }
    },
  );

  it('checks the display settings of an embed', () => {
    expect(() =>
      assertValidLayoutStyle(PageBlockType.EMBED, {
        width: 50,
        align: 'center',
        aspect: 'custom',
        height: 600,
      }),
    ).not.toThrow();
    expect(() => assertValidLayoutStyle(PageBlockType.EMBED, {})).not.toThrow();
    for (const style of [
      { width: 33 },
      { width: '50' },
      { align: 'right' },
      { aspect: '21:9' },
      { height: 5000 },
      { height: 100 },
      { height: 300.5 },
    ]) {
      expect(() => assertValidLayoutStyle(PageBlockType.EMBED, style)).toThrow(
        BadRequestException,
      );
    }
  });
});
