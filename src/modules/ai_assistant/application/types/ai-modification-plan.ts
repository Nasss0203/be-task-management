import { type RowValueData } from 'src/modules/database/domain/aggregates/row/row-value.type';

import { PageBlockType } from 'src/shared/domain/page-block-type.enum';
import {
  AI_MODIFICATION_CONTEXT_REQUEST_REASONS,
  AI_MODIFICATION_OPERATION_TYPES,
  AI_MODIFICATION_PLAN_SCHEMA_VERSION,
  AI_MODIFICATION_PLAN_STATUSES,
  AI_MODIFICATION_PLAN_TYPE,
  AI_NEW_DATABASE_PROPERTY_TYPES,
} from '../constants/ai-modification-plan.constant';

export type AiModificationPlanStatus =
  (typeof AI_MODIFICATION_PLAN_STATUSES)[number];

export type AiModificationOperationType =
  (typeof AI_MODIFICATION_OPERATION_TYPES)[number];

export type AiModificationContextRequestReason =
  (typeof AI_MODIFICATION_CONTEXT_REQUEST_REASONS)[number];

export interface AiModificationDatabaseRowInput {
  values: Record<string, RowValueData>;
}

export interface AiCreateDatabaseRowsOperation {
  type: 'CREATE_DATABASE_ROWS';
  databaseId: string;
  rows: AiModificationDatabaseRowInput[];
}

export interface AiTextBlockInput {
  type: PageBlockType.TEXT;
  content: {
    text: string;
  };
}

export interface AiQuoteBlockInput {
  type: PageBlockType.QUOTE;
  content: {
    text: string;
  };
}

export interface AiTodoBlockInput {
  type: PageBlockType.TODO;
  content: {
    text: string;
    checked: boolean;
  };
}

export interface AiToggleBlockInput {
  type: PageBlockType.TOGGLE;
  content: {
    text: string;
  };
}

export interface AiPlainTextBlockInput {
  type:
    | PageBlockType.CALLOUT
    | PageBlockType.BULLETED_LIST
    | PageBlockType.NUMBERED_LIST;
  content: {
    text: string;
  };
}

export interface AiDividerBlockInput {
  type: PageBlockType.DIVIDER;
  content: Record<string, never>;
}

export interface AiHeaderBlockInput {
  type: PageBlockType.HEADER;
  content: {
    text: string;
  };
  styleConfig?: {
    level?: number;
  };
}

export type AiModificationBlockInput =
  | AiTextBlockInput
  | AiQuoteBlockInput
  | AiTodoBlockInput
  | AiToggleBlockInput
  | AiHeaderBlockInput
  | AiPlainTextBlockInput
  | AiDividerBlockInput;

export type AiNewDatabasePropertyType =
  (typeof AI_NEW_DATABASE_PROPERTY_TYPES)[number];

export interface AiNewDatabasePropertyInput {
  name: string;
  type: AiNewDatabasePropertyType;
  options?: string[];
}

export interface AiCreateDatabaseOperation {
  type: 'CREATE_DATABASE';
  parentBlockId: string | null;
  afterBlockId: string | null;
  name: string;
  properties: AiNewDatabasePropertyInput[];
}

export interface AiInsertBlocksOperation {
  type: 'INSERT_BLOCKS';

  /**
   * Existing parent block from AiPageContext.
   *
   * null means root-level insertion.
   */
  parentBlockId: string | null;

  /**
   * Existing sibling block from AiPageContext.
   *
   * null means append to the end of the sibling group.
   */
  afterBlockId: string | null;

  blocks: AiModificationBlockInput[];
}

export interface AiSetTodoCheckedOperation {
  type: 'SET_TODO_CHECKED';

  /** Existing TODO block from AiPageContext. */
  blockId: string;

  /**
   * Shown in the draft only. Must equal the block's current text, so this
   * operation can never rename a to-do.
   */
  text: string;
  checked: boolean;
}

export interface AiSetBlockTextOperation {
  type: 'SET_BLOCK_TEXT';

  /** Existing TEXT, HEADER, QUOTE, TODO or TOGGLE block from AiPageContext. */
  blockId: string;

  /** Must equal the block's current text (draft and Apply). */
  oldText: string;

  /** Replaces only content.text; at most 2000 characters. */
  newText: string;
}

export interface AiDeleteBlockOperation {
  type: 'DELETE_BLOCK';

  /** Existing TEXT, HEADER, QUOTE, TODO or TOGGLE block from AiPageContext. */
  blockId: string;

  /** Must equal the block's current text (draft and Apply). */
  text: string;

  /**
   * Blocks nested in it, deleted with it. Must match the page, so a block
   * nested after the draft is never deleted unseen.
   */
  childCount: number;
}

export type AiModificationOperation =
  | AiCreateDatabaseRowsOperation
  | AiCreateDatabaseOperation
  | AiInsertBlocksOperation
  | AiSetTodoCheckedOperation
  | AiSetBlockTextOperation
  | AiDeleteBlockOperation;

export interface AiModificationContextRequest {
  /**
   * Machine-readable reason from the supported Planner whitelist.
   */
  reason: AiModificationContextRequestReason;

  /**
   * Human-readable explanation of the missing context.
   */
  description: string;

  /**
   * Optional existing database reference from AiPageContext.
   */
  databaseId?: string;

  /**
   * Optional existing block reference from AiPageContext.
   */
  blockId?: string;

  /**
   * Optional clarification question for the user.
   */
  question?: string;
}

export interface AiModificationPlanReady {
  schemaVersion: typeof AI_MODIFICATION_PLAN_SCHEMA_VERSION;
  type: typeof AI_MODIFICATION_PLAN_TYPE;
  pageId: string;
  status: 'PLAN_READY';
  summary: string;
  operations: AiModificationOperation[];
}

export interface AiModificationPlanNeedMoreContext {
  schemaVersion: typeof AI_MODIFICATION_PLAN_SCHEMA_VERSION;
  type: typeof AI_MODIFICATION_PLAN_TYPE;
  pageId: string;
  status: 'NEED_MORE_CONTEXT';
  summary: string;

  /**
   * NEED_MORE_CONTEXT must never contain executable operations.
   */
  operations: [];

  contextRequests: AiModificationContextRequest[];
}

export type AiModificationPlan =
  | AiModificationPlanReady
  | AiModificationPlanNeedMoreContext;
