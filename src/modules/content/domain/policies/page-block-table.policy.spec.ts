import { BadRequestException } from '@nestjs/common';
import { PageBlockType } from 'src/shared/domain/page-block-type.enum';
import { assertValidTableContent } from './page-block-table.policy';

const { TABLE_SIMPLE, TEXT } = PageBlockType;
const table = (cell: Record<string, unknown>, columnWidths?: unknown) => ({
  rows: [
    { id: 'r1', cells: [{ id: 'a', text: '' }] },
    { id: 'r2', cells: [{ id: 'b', text: '', ...cell }] },
  ],
  ...(columnWidths !== undefined && { columnWidths }),
});
const check = (content: Parameters<typeof assertValidTableContent>[1]) => () =>
  assertValidTableContent(TABLE_SIMPLE, content);

describe('assertValidTableContent', () => {
  it('accepts tables without colors or widths', () => {
    for (const content of [
      undefined,
      null,
      {},
      { rows: [] },
      { rows: [null, {}, { cells: [null] }] },
      table({}),
    ]) {
      expect(check(content)).not.toThrow();
    }
  });

  it('accepts palette and hex colors on a cell and automatic or fixed widths', () => {
    expect(
      check(table({ text_color: 'red', background_color: '#1a7f5a' }, [80])),
    ).not.toThrow();
    expect(check(table({}, [null, 1200]))).not.toThrow();
  });

  it.each(['text_color', 'background_color'])(
    'rejects an invalid %s on any cell',
    (key) => {
      for (const color of ['red;', '#12', '#gggggg', '', null, 3]) {
        expect(check(table({ [key]: color }))).toThrow(BadRequestException);
      }
    },
  );

  it('rejects widths outside the limits', () => {
    for (const widths of [[5], [79], [1201], [100.5], ['100'], {}, null, 100]) {
      expect(check(table({}, widths))).toThrow(BadRequestException);
    }
  });

  it('leaves other block types alone', () => {
    expect(() =>
      assertValidTableContent(TEXT, table({ text_color: 'red;' }, [5])),
    ).not.toThrow();
  });
});
