import { PropertyType } from 'src/modules/database/domain/enums/property-type.enum';
import {
  buildDatabaseCsv,
  escapeCsvCell,
  type ExportProperty,
} from './database-csv';

const UTF8_BOM = String.fromCharCode(0xfeff);

const properties: ExportProperty[] = [
  { id: 'title', name: 'Tên', type: PropertyType.TITLE, options: [] },
  {
    id: 'status',
    name: 'Trạng thái',
    type: PropertyType.SELECT,
    options: [{ id: 'o1', name: 'Đang làm' }],
  },
  {
    id: 'tags',
    name: 'Tags',
    type: PropertyType.MULTI_SELECT,
    options: [
      { id: 't1', name: 'BE' },
      { id: 't2', name: 'FE' },
    ],
  },
  { id: 'due', name: 'Hạn', type: PropertyType.DATE, options: [] },
  { id: 'done', name: 'Xong', type: PropertyType.CHECKBOX, options: [] },
  { id: 'who', name: 'Người', type: PropertyType.PERSON, options: [] },
  { id: 'points', name: 'Điểm', type: PropertyType.NUMBER, options: [] },
  { id: 'file', name: 'File', type: PropertyType.FILE, options: [] },
];

describe('buildDatabaseCsv', () => {
  it('writes BOM, CRLF rows and formats every property type', () => {
    const csv = buildDatabaseCsv(
      properties,
      [
        {
          id: 'r1',
          values: new Map<string, unknown>([
            ['title', 'Viết API, test'],
            ['status', 'o1'],
            ['tags', ['t2', 't1', 'gone']],
            ['due', { start: '2026-11-28T09:30:00.000Z', end: '2026-11-30' }],
            ['done', true],
            ['who', ['u1', 'u2']],
            ['points', 8],
            ['file', ['x']],
          ]),
        },
        {
          id: 'r2',
          values: new Map<string, unknown>([['due', { start: '2026-12-01' }]]),
        },
      ],
      new Map([['u1', 'Nguyễn An']]),
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Tên,Trạng thái,Tags,Hạn,Xong,Người,Điểm,File',
      '"Viết API, test",Đang làm,"FE, BE",2026-11-28 09:30 → 2026-11-30,TRUE,Nguyễn An,8,',
      ',,,2026-12-01,,,,',
    ]);
  });

  it('writes only the header for an empty database', () => {
    expect(buildDatabaseCsv(properties.slice(0, 2), [], new Map())).toBe(
      `${UTF8_BOM}Tên,Trạng thái`,
    );
  });
});

describe('escapeCsvCell', () => {
  it.each([
    ['=SUM(A1)', "'=SUM(A1)"],
    ['-1', "'-1"],
    ['say "hi"', '"say ""hi"""'],
    ['a\nb', '"a\nb"'],
    ['plain', 'plain'],
  ])('escapes %j', (input, expected) => {
    expect(escapeCsvCell(input)).toBe(expected);
  });
});
