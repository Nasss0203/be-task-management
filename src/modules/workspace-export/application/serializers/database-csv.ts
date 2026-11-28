import { PropertyType } from 'src/modules/database/domain/enums/property-type.enum';

export type ExportProperty = {
  id: string;
  name: string;
  type: PropertyType;
  options: { id: string; name: string }[];
};

export type ExportRow = {
  id: string;
  values: Map<string, unknown>;
};

const UTF8_BOM = String.fromCharCode(0xfeff);
const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

function formatDateText(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length < 10) return '';
  const day = raw.slice(0, 10);
  const time = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(raw)?.[1];
  return time ? `${day} ${time}` : day;
}

function optionNames(property: ExportProperty, ids: unknown[]): string {
  const nameById = new Map(
    property.options.map((option) => [option.id, option.name]),
  );
  return ids
    .map((id) => (typeof id === 'string' ? nameById.get(id) : undefined))
    .filter((name): name is string => Boolean(name))
    .join(', ');
}

function personNames(
  value: unknown,
  people: ReadonlyMap<string, string>,
): string {
  return Array.isArray(value)
    ? value
        .map((id) => (typeof id === 'string' ? people.get(id) : undefined))
        .filter((name): name is string => Boolean(name))
        .join(', ')
    : '';
}

export function formatCsvValue(
  property: ExportProperty,
  value: unknown,
  people: ReadonlyMap<string, string>,
): string {
  if (value === null || value === undefined) return '';

  switch (property.type) {
    case PropertyType.SELECT:
    case PropertyType.STATUS:
      return optionNames(property, [value]);

    case PropertyType.MULTI_SELECT:
      return Array.isArray(value) ? optionNames(property, value) : '';

    case PropertyType.CHECKBOX:
      return value === true ? 'TRUE' : 'FALSE';

    case PropertyType.DATE: {
      if (typeof value !== 'object' || !('start' in value)) return '';
      const { start, end } = value as { start?: unknown; end?: unknown };
      const startText = formatDateText(start);
      const endText = formatDateText(end);
      return startText && endText ? `${startText} → ${endText}` : startText;
    }

    case PropertyType.PERSON:
      return personNames(value, people);

    case PropertyType.FILE:
    case PropertyType.CREATED_TIME:
    case PropertyType.UPDATED_TIME:
    case PropertyType.CREATED_BY:
      return '';

    default:
      return typeof value === 'string' || typeof value === 'number'
        ? String(value)
        : '';
  }
}

export function escapeCsvCell(text: string): string {
  const safe = FORMULA_PREFIX.test(text) ? `'${text}` : text;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildDatabaseCsv(
  properties: ExportProperty[],
  rows: ExportRow[],
  people: ReadonlyMap<string, string>,
): string {
  const header = properties.map((property) => escapeCsvCell(property.name));
  const lines = rows.map((row) =>
    properties
      .map((property) =>
        escapeCsvCell(
          formatCsvValue(property, row.values.get(property.id), people),
        ),
      )
      .join(','),
  );

  return `${UTF8_BOM}${[header.join(','), ...lines].join('\r\n')}`;
}
