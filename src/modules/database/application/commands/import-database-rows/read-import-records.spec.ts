import { BadRequestException } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CSV_IMPORT_LIMITS } from './read-csv-records';
import {
  IMPORT_FILE_NAME,
  excelCellText,
  readImportRecords,
} from './read-import-records';

const sample = readFileSync(join(__dirname, '__fixtures__/import-sample.xlsx'));

describe('readImportRecords', () => {
  it('reads the first sheet of an .xlsx file as text cells', async () => {
    await expect(readImportRecords(sample)).resolves.toEqual({
      headers: ['Name', 'Amount', 'Done', 'Due', 'Meeting'],
      rows: [
        ['Task A', '1234.5', 'true', '2026-12-17', '2026-12-17 09:30'],
        ['Task B', '0.1', 'false', '', ''],
      ],
    });
  });

  it('still reads CSV files', async () => {
    await expect(
      readImportRecords(Buffer.from('Name;Amount\nTask A;3\n')),
    ).resolves.toEqual({
      headers: ['Name', 'Amount'],
      rows: [['Task A', '3']],
    });
  });

  it('rejects a broken .xlsx file', async () => {
    const broken = Buffer.concat([sample.subarray(0, 200), Buffer.alloc(50)]);

    await expect(readImportRecords(broken)).rejects.toThrow(
      new BadRequestException('The file is not a valid .xlsx file'),
    );
  });

  it('keeps the shared column limit', async () => {
    const header = Array.from(
      { length: CSV_IMPORT_LIMITS.maxColumns + 1 },
      (_, index) => `C${index}`,
    ).join(',');

    await expect(readImportRecords(Buffer.from(`${header}\n`))).rejects.toThrow(
      `An import file can have at most ${CSV_IMPORT_LIMITS.maxColumns} columns`,
    );
  });
});

describe('excelCellText', () => {
  it('formats dates without a time as a day', () => {
    expect(excelCellText(new Date(Date.UTC(2026, 0, 5)) as never)).toBe(
      '2026-01-05',
    );
  });
});

describe('IMPORT_FILE_NAME', () => {
  it.each([
    ['tasks.csv', true],
    ['Tasks.XLSX', true],
    ['tasks.xls', false],
    ['tasks.txt', false],
  ])('%s → %s', (name, accepted) => {
    expect(IMPORT_FILE_NAME.test(name)).toBe(accepted);
  });
});
