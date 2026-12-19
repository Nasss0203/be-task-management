import { BadRequestException } from '@nestjs/common';
import { readSheet, type CellValue } from 'read-excel-file/node';

import {
  readCsvRecords,
  toImportRecords,
  type CsvRecords,
} from './read-csv-records';

export const IMPORT_FILE_NAME = /\.(csv|xlsx)$/i;

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

const pad = (value: number) => String(value).padStart(2, '0');

function dateText(date: Date): string {
  const day = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  const hasTime =
    date.getUTCHours() !== 0 ||
    date.getUTCMinutes() !== 0 ||
    date.getUTCSeconds() !== 0;
  return hasTime
    ? `${day} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`
    : day;
}

export function excelCellText(value: CellValue<string> | null): string {
  if (value === null) return '';
  if (value instanceof Date) return dateText(value);
  return String(value);
}

export async function readXlsxRecords(file: Buffer): Promise<CsvRecords> {
  let rows: (CellValue<string> | null)[][];
  try {
    rows = await readSheet<string>(file, 1, { parseNumber: (text) => text });
  } catch {
    throw new BadRequestException('The file is not a valid .xlsx file');
  }

  return toImportRecords(
    rows
      .map((row) => row.map(excelCellText))
      .filter((row) => row.some((cell) => cell.trim() !== '')),
  );
}

export async function readImportRecords(file: Buffer): Promise<CsvRecords> {
  return file.subarray(0, ZIP_SIGNATURE.length).equals(ZIP_SIGNATURE)
    ? readXlsxRecords(file)
    : readCsvRecords(file);
}
