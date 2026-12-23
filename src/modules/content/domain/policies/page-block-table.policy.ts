import { BadRequestException } from '@nestjs/common';
import type { PageBlockJson } from 'src/shared/domain/page-block.types';
import { PageBlockType } from 'src/shared/domain/page-block-type.enum';
import { assertBlockColor } from './page-block-container.policy';

export const MIN_TABLE_COLUMN_WIDTH = 80;
export const MAX_TABLE_COLUMN_WIDTH = 1200;

function readList(value: unknown, key: string): unknown[] {
  const list = (value as Record<string, unknown> | null)?.[key];
  return Array.isArray(list) ? list : [];
}

function assertColumnWidths(widths: unknown): void {
  if (widths === undefined) {
    return;
  }

  const isValid =
    Array.isArray(widths) &&
    widths.every(
      (width: unknown) =>
        width === null ||
        (Number.isInteger(width) &&
          (width as number) >= MIN_TABLE_COLUMN_WIDTH &&
          (width as number) <= MAX_TABLE_COLUMN_WIDTH),
    );

  if (!isValid) {
    throw new BadRequestException(
      `columnWidths must hold null or integers between ${MIN_TABLE_COLUMN_WIDTH} and ${MAX_TABLE_COLUMN_WIDTH}`,
    );
  }
}

export function assertValidTableContent(
  type: PageBlockType,
  content: PageBlockJson | undefined,
): void {
  if (type !== PageBlockType.TABLE_SIMPLE || !content) {
    return;
  }

  assertColumnWidths((content as Record<string, unknown>).columnWidths);

  for (const row of readList(content, 'rows')) {
    for (const cell of readList(row, 'cells')) {
      const colors = cell as Record<string, unknown> | null;
      assertBlockColor('text_color', colors?.text_color);
      assertBlockColor('background_color', colors?.background_color);
    }
  }
}
