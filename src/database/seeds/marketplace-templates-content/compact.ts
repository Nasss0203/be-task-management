import type {
  PresetDatabaseDefinition,
  PresetDatabaseValue,
} from '../../../modules/content/application/ports/content-page-provisioning.port';
import { DatabaseViewType } from '../../../modules/database/domain/enums/database-view-type.enum';
import { PropertyType } from '../../../modules/database/domain/enums/property-type.enum';
import {
  type BlockSpec,
  buildBlocks,
  bullets,
  callout,
  divider,
  heading,
  quote,
  steps,
  table,
  text,
  todos,
  toggle,
} from './blocks';

const cells = (line: string) => line.split('|').map((cell) => cell.trim());

function parseLines(lines: string[]): BlockSpec[] {
  const result: BlockSpec[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const value = line.slice(line.indexOf(' ') + 1);
    if (line === '---') result.push(divider());
    else if (line.startsWith('## ')) result.push(heading(value));
    else if (line.startsWith('! ')) result.push(callout(value));
    else if (line.startsWith('> ')) result.push(quote(value));
    else if (line.startsWith('- ')) result.push(...bullets(value));
    else if (line.startsWith('1. ')) result.push(...steps(value));
    else if (line.startsWith('[] ')) result.push(...todos(value));
    else if (line.startsWith('|')) {
      const rows = [line];
      while (lines[index + 1]?.startsWith('|')) rows.push(lines[++index]);
      result.push(table(...rows.map((row) => cells(row.slice(1)))));
    } else if (line.startsWith('+ ')) {
      const children: string[] = [];
      while (lines[index + 1]?.startsWith('  '))
        children.push(lines[++index].slice(2));
      result.push(toggle(value, ...parseLines(children)));
    } else result.push(text(line));
  }
  return result;
}

export const page = (source: string) =>
  buildBlocks(
    parseLines(source.split('\n').filter((line) => line.trim() !== '')),
  );

const TYPES: Record<string, PropertyType> = {
  title: PropertyType.TITLE,
  status: PropertyType.STATUS,
  select: PropertyType.SELECT,
  text: PropertyType.TEXT,
  number: PropertyType.NUMBER,
  date: PropertyType.DATE,
  check: PropertyType.CHECKBOX,
  person: PropertyType.PERSON,
};

const COLORS = ['#3B82F6', '#22C55E', '#EAB308', '#EF4444', '#8B5CF6'];

function toValue(type: PropertyType, cell: string): PresetDatabaseValue {
  if (type === PropertyType.NUMBER) return Number(cell);
  if (type === PropertyType.DATE) return { daysFromToday: Number(cell) };
  if (type === PropertyType.CHECKBOX) return cell === 'yes';
  return cell;
}

export function database(
  name: string,
  columns: string,
  views: string,
  rows: string,
): PresetDatabaseDefinition {
  const properties = columns.split(';').map((column, index) => {
    const [label, kind, options] = column.trim().split(':');
    return {
      key: `column${index}`,
      name: label,
      type: TYPES[kind],
      ...(options && {
        options: options.split(',').map((option, position) => ({
          name: option,
          color: COLORS[position % COLORS.length],
        })),
      }),
    };
  });
  return {
    name,
    properties,
    views: views.split(' ').map((view) => ({
      name: view[0] + view.slice(1).toLowerCase(),
      type: DatabaseViewType[view as keyof typeof DatabaseViewType],
    })),
    rows: rows
      .trim()
      .split('\n')
      .map((row) => {
        const values = cells(row);
        return Object.fromEntries(
          properties.flatMap((property, index) =>
            values[index]
              ? [[property.key, toValue(property.type, values[index])]]
              : [],
          ),
        );
      }),
  };
}
