import { DatabaseViewType } from 'src/modules/database/domain/enums/database-view-type.enum';
import { PropertyType } from 'src/modules/database/domain/enums/property-type.enum';
import { PageBlockType } from 'src/shared/domain/page-block-type.enum';
import { TemplateSnapshotFingerprintService } from './template-snapshot-fingerprint.service';

describe('TemplateSnapshotFingerprintService', () => {
  const service = new TemplateSnapshotFingerprintService();

  function snapshot() {
    return {
      blocks: [
        {
          sourceId: 'block-1',
          parentSourceId: null,
          type: PageBlockType.TEXT,
          title: 'Title',
          orderIndex: 1,
          content: { text: 'Hello', marks: { bold: true, color: 'red' } },
        },
      ],
      databases: [
        {
          database: { id: 'db', name: 'Tasks' },
          properties: [
            {
              id: 'status',
              name: 'Status',
              type: PropertyType.STATUS,
              position: '1',
              options: [{ id: 'todo', name: 'To do', position: '1' }],
            },
          ],
          rows: [
            {
              id: 'row-1',
              values: [{ id: 'v1', propertyId: 'status', value: 'todo' }],
            },
          ],
          views: [
            {
              id: 'view',
              name: 'Table',
              type: DatabaseViewType.TABLE,
              position: '1',
              properties: [{ propertyId: 'status', position: '1' }],
            },
          ],
        },
      ],
    };
  }

  type Snapshot = ReturnType<typeof snapshot>;
  const compute = (change: (value: Snapshot) => void = () => undefined) => {
    const value = snapshot();
    change(value);
    return service.compute(value as never);
  };

  it.each<[string, (value: Snapshot) => void]>([
    [
      'the order of JSON keys',
      (value) => {
        value.blocks[0].content = {
          marks: { color: 'red', bold: true },
          text: 'Hello',
        };
      },
    ],
    [
      'spaces around names',
      (value) => {
        value.databases[0].database.name = ' Tasks ';
      },
    ],
    [
      'row and value ids',
      (value) => {
        value.databases[0].rows[0].id = 'row-2';
        value.databases[0].rows[0].values[0].id = 'v2';
      },
    ],
    [
      'default values',
      (value) => {
        Object.assign(value.blocks[0], { isOpen: true, styleConfig: null });
        Object.assign(value.databases[0].views[0].properties[0], {
          visible: true,
          width: null,
        });
      },
    ],
  ])('stays the same for %s', (_name, change) => {
    expect(compute()).toMatch(/^[0-9a-f]{64}$/);
    expect(compute(change)).toBe(compute());
  });

  it.each<[string, (value: Snapshot) => void]>([
    [
      'block content',
      (value) => {
        value.blocks[0].content.text = 'Hi';
      },
    ],
    [
      'block order',
      (value) => {
        value.blocks[0].orderIndex = 2;
      },
    ],
    [
      'an option name',
      (value) => {
        value.databases[0].properties[0].options[0].name = 'Doing';
      },
    ],
    [
      'a row value',
      (value) => {
        value.databases[0].rows[0].values[0].value = 'done';
      },
    ],
    [
      'view visibility',
      (value) => {
        Object.assign(value.databases[0].views[0].properties[0], {
          visible: false,
        });
      },
    ],
  ])('changes with %s', (_name, change) => {
    expect(compute(change)).not.toBe(compute());
  });
});
