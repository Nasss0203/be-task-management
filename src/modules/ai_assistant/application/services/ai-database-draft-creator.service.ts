import { Injectable } from '@nestjs/common';

import { AddPropertyOptionCommand } from 'src/modules/database/application/commands/add-property-option/add-property-option.command';
import { AddPropertyOptionHandler } from 'src/modules/database/application/commands/add-property-option/add-property-option.handler';
import { AddPropertyCommand } from 'src/modules/database/application/commands/add-property/add-property.command';
import { AddPropertyHandler } from 'src/modules/database/application/commands/add-property/add-property.handler';
import { CreateDatabaseRowCommand } from 'src/modules/database/application/commands/create-database-row/create-database-row.command';
import { CreateDatabaseRowHandler } from 'src/modules/database/application/commands/create-database-row/create-database-row.handler';
import { CreateDatabaseCommand } from 'src/modules/database/application/commands/create-database/create-database.command';
import { CreateDatabaseHandler } from 'src/modules/database/application/commands/create-database/create-database.handler';
import { CreateDatabaseViewCommand } from 'src/modules/database/application/commands/create-database-view/create-database-view.command';
import { CreateDatabaseViewHandler } from 'src/modules/database/application/commands/create-database-view/create-database-view.handler';
import { RenamePropertyCommand } from 'src/modules/database/application/commands/rename-property/rename-property.command';
import { RenamePropertyHandler } from 'src/modules/database/application/commands/rename-property/rename-property.handler';
import { SetRowValueCommand } from 'src/modules/database/application/commands/set-row-value/set-row-value.command';
import { SetRowValueHandler } from 'src/modules/database/application/commands/set-row-value/set-row-value.handler';
import type { RowValueData } from 'src/modules/database/domain/aggregates/row/row-value.type';
import { PropertyType } from 'src/modules/database/domain/enums/property-type.enum';

import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';

import type { PageCompositionDatabaseDraft } from '../types/page-composition-draft';

export interface CreatedDatabaseDraft {
  databaseId: string;
  propertyIds: Map<string, string>;
  optionIds: Map<string, Map<string, string>>;
  viewIds: Map<string, string>;
  rowIds: Map<string, string>;
}

@Injectable()
export class AiDatabaseDraftCreator {
  constructor(
    private readonly createDatabaseHandler: CreateDatabaseHandler,

    private readonly renamePropertyHandler: RenamePropertyHandler,

    private readonly addPropertyHandler: AddPropertyHandler,

    private readonly addPropertyOptionHandler: AddPropertyOptionHandler,

    private readonly createDatabaseViewHandler: CreateDatabaseViewHandler,

    private readonly createDatabaseRowHandler: CreateDatabaseRowHandler,

    private readonly setRowValueHandler: SetRowValueHandler,
  ) {}

  async create(
    pageId: string,
    databaseDraft: PageCompositionDatabaseDraft,
    context: PersistenceContext,
    actorId: string | null = null,
  ): Promise<CreatedDatabaseDraft> {
    const propertyIds = new Map<string, string>();

    const optionIds = new Map<string, Map<string, string>>();

    const database = await this.createDatabaseHandler.execute(
      new CreateDatabaseCommand(pageId, databaseDraft.name, true, actorId),
      context,
    );

    const defaultTitleProperty = database
      .getProperties()
      .find((property) => property.getType() === PropertyType.TITLE);

    if (!defaultTitleProperty) {
      throw new Error('Created database is missing default TITLE property');
    }

    const titleDraft = databaseDraft.properties.find(
      (property) => property.type === PropertyType.TITLE,
    );

    if (titleDraft) {
      const titleRef = this.normalizeRef(titleDraft.ref);

      propertyIds.set(titleRef, defaultTitleProperty.getId());

      if (titleDraft.name.trim() !== defaultTitleProperty.getName()) {
        await this.renamePropertyHandler.execute(
          new RenamePropertyCommand(
            database.getId(),
            defaultTitleProperty.getId(),
            titleDraft.name,
          ),
          context,
        );
      }
    }

    for (const propertyDraft of databaseDraft.properties) {
      if (propertyDraft.type === PropertyType.TITLE) {
        continue;
      }

      const createdProperty = await this.addPropertyHandler.execute(
        new AddPropertyCommand(
          database.getId(),
          propertyDraft.name,
          propertyDraft.type,
        ),
        context,
      );

      const propertyRef = this.normalizeRef(propertyDraft.ref);

      propertyIds.set(propertyRef, createdProperty.id);

      if (propertyDraft.type === PropertyType.SELECT) {
        const propertyOptionIds = new Map<string, string>();

        for (const optionDraft of propertyDraft.options) {
          const createdOption = await this.addPropertyOptionHandler.execute(
            new AddPropertyOptionCommand(
              database.getId(),
              createdProperty.id,
              optionDraft.name,
              optionDraft.color ?? null,
            ),
            context,
          );

          propertyOptionIds.set(
            this.normalizeRef(optionDraft.ref),
            createdOption.getId(),
          );
        }

        optionIds.set(propertyRef, propertyOptionIds);
      }
    }

    const viewIds = new Map<string, string>();

    for (const viewDraft of databaseDraft.views) {
      const createdView = await this.createDatabaseViewHandler.execute(
        new CreateDatabaseViewCommand(
          database.getId(),
          viewDraft.name,
          viewDraft.type,
        ),
        context,
      );

      viewIds.set(this.normalizeRef(viewDraft.ref), createdView.id);
    }

    const rowIds = new Map<string, string>();

    for (const rowDraft of databaseDraft.rows) {
      const createdRow = await this.createDatabaseRowHandler.execute(
        new CreateDatabaseRowCommand(database.getId()),
        context,
      );

      const rowRef = this.normalizeOptionalRef(rowDraft.ref);

      if (rowRef !== null) {
        rowIds.set(rowRef, createdRow.id);
      }

      for (const [rawPropertyRef, draftValue] of Object.entries(
        rowDraft.values,
      )) {
        const propertyRef = this.normalizeRef(rawPropertyRef);

        const propertyDraft = databaseDraft.properties.find(
          (property) => this.normalizeRef(property.ref) === propertyRef,
        );

        if (!propertyDraft) {
          throw new Error(
            `Database row references unknown property "${propertyRef}"`,
          );
        }

        const propertyId = propertyIds.get(propertyRef);

        if (!propertyId) {
          throw new Error(`Property "${propertyRef}" has not been created`);
        }

        const resolvedValue = this.resolveRowValue(
          propertyDraft,
          draftValue,
          optionIds,
        );

        await this.setRowValueHandler.execute(
          new SetRowValueCommand(createdRow.id, propertyId, resolvedValue),
          context,
        );
      }
    }

    return {
      databaseId: database.getId(),
      propertyIds,
      optionIds,
      viewIds,
      rowIds,
    };
  }

  private resolveRowValue(
    propertyDraft: PageCompositionDatabaseDraft['properties'][number],
    value: PageCompositionDatabaseDraft['rows'][number]['values'][string],
    optionIds: Map<string, Map<string, string>>,
  ): RowValueData {
    if (value === null) {
      return null;
    }

    if (propertyDraft.type !== PropertyType.SELECT) {
      return value as RowValueData;
    }

    if (
      typeof value !== 'object' ||
      Array.isArray(value) ||
      !('optionRef' in value) ||
      typeof value.optionRef !== 'string'
    ) {
      throw new Error(
        `SELECT property "${propertyDraft.ref}" requires an optionRef`,
      );
    }

    const propertyRef = this.normalizeRef(propertyDraft.ref);

    const optionRef = this.normalizeRef(value.optionRef);

    const optionId = optionIds.get(propertyRef)?.get(optionRef);

    if (!optionId) {
      throw new Error(
        `SELECT option "${optionRef}" for property "${propertyRef}" has not been created`,
      );
    }

    return optionId;
  }

  private normalizeRef(ref: string): string {
    return ref.trim();
  }

  private normalizeOptionalRef(ref: string | null | undefined): string | null {
    if (ref === undefined || ref === null) {
      return null;
    }

    return ref.trim();
  }
}
