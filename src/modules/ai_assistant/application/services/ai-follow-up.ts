import { foldInstruction } from './ai-instruction-evidence';
import { normalizeCommand } from './ai-sentence-normalize';

export type FollowUpVerb =
  | 'DELETE'
  | 'EDIT'
  | 'TICK'
  | 'UNTICK'
  | 'UNDO'
  | 'MORE'
  | 'ADD_ROWS'
  | 'DISCARD';

export interface FollowUp {
  verb: FollowUpVerb;
  newText?: string;
  count?: number;
}

const PRONOUN =
  '(?:no|chung|chung no|(?:cai )?do|(?:cai )?nay|(?:cai )?vua (?:them|sua|tao|roi)|may cai do|may cai vua them|cac cai do|cac cai vua them|it|them|that|that one|those)';

const NOT = '(?:khong|ko|k|hong|hok)';
const NO_MORE = `(?:khoi|khoi (?:can|them|lam)|${NOT} (?:can|them|muon|lam)(?: (?:them|lam))?|dung them)`;
const DROP = `(?:bo|huy)(?: (?:ban nhap|${PRONOUN}))?`;
const DISCARD = new RegExp(
  `^(?:(?:a|u|uh|o|e|nah|no) )*(?:ma )?(?:thoi(?: (?:${NO_MORE}|${DROP}))?|${NO_MORE}|${DROP}|(?:(?:minh|toi|em) )?doi y|cancel(?: it| that)?|never ?mind|forget it)(?: (?:di|dau|nua|roi|luon|nha|nhe|a))*$`,
  'u',
);

const PATTERNS: [FollowUpVerb, RegExp][] = [
  ['UNTICK', new RegExp(`^(?:bo tich|bo danh dau|uncheck) ${PRONOUN}$`, 'u')],
  [
    'TICK',
    new RegExp(
      `^(?:tich|danh dau|check|mark)(?: xong)? ${PRONOUN}(?: (?:xong|la xong|da xong|done|as done))?$`,
      'u',
    ),
  ],
  [
    'DELETE',
    new RegExp(`^(?:xoa|bo|go|delete|remove)(?: bo)?(?: ${PRONOUN})?$`, 'u'),
  ],
  [
    'EDIT',
    new RegExp(
      `^(?:sua|doi|thay|change|edit|rename) ${PRONOUN} (?:thanh|sang|to) .+$`,
      'u',
    ),
  ],
  [
    'UNDO',
    /^(?:(?:doi|tra|lam|quay|de) lai nhu cu|hoan tac|undo|quay lai|revert)$/u,
  ],
  [
    'ADD_ROWS',
    /^(?:tao them|them|bo sung|dien them|dien|ghi them)(?: (\d+|hai|ba|bon|nam|mot vai|vai|mot so|mot it))?(?: (?:dong|hang|du lieu|data|muc|ban ghi))+(?: (?:mau|nua|moi))?(?: (?:vao|cho|trong|o))*(?: (?:cai|cac))? bang(?: (?:nay|do|vua tao|moi tao|tren))?(?: (?:nua|di|nhe|voi|giup (?:toi|minh)))*$/u,
  ],
  [
    'ADD_ROWS',
    /^(?:tao them|them|bo sung|dien them|ghi them)(?: (\d+|hai|ba|bon|nam|mot vai|vai|mot so|mot it))? (?:dong|hang|ban ghi)(?: (?:mau|moi))? nua(?: (?:di|nhe))?$/u,
  ],
  [
    'MORE',
    /^(?:them|add)(?: (?:\d+|mot vai|vai|mot it|mot so|some))?(?: (?:viec|cai|to-do|todo|dong|muc|items?|tasks?))? (?:nua|more|khac)(?: di)?$/u,
  ],
  ['DISCARD', DISCARD],
];

const COUNT_WORDS: Record<string, number> = { hai: 2, ba: 3, bon: 4, nam: 5 };

const NEW_TEXT = /\s(?:thành|thanh|sang|to)\s+(.+)$/iu;

export function detectFollowUp(instruction: string): FollowUp | null {
  const folded = normalizeCommand(
    foldInstruction(instruction)
      .toLowerCase()
      .replace(/[.!?]+$/u, ''),
  );
  for (const [verb, pattern] of PATTERNS) {
    const match = pattern.exec(
      verb === 'DISCARD' ? folded.replace(/[\s,.!]+/gu, ' ').trim() : folded,
    );
    if (!match) continue;
    if (verb === 'ADD_ROWS') {
      const count = Number(match[1]) || COUNT_WORDS[match[1] ?? ''];
      return count ? { verb, count } : { verb };
    }
    if (verb !== 'EDIT') return { verb };
    const newText = NEW_TEXT.exec(
      instruction.trim().replace(/[.!]+$/u, ''),
    )?.[1]
      ?.replace(/^["'“”‘’]+|["'“”‘’]+$/gu, '')
      .trim();
    return newText ? { verb, newText } : null;
  }
  return null;
}

interface PlanOperation {
  type: string;
  blockId?: string;
  text?: string;
  oldText?: string;
  newText?: string;
  checked?: boolean;
  blocks?: { type?: string; content?: { text?: string } }[];
}

export interface PreviousTurn {
  generationId: string;
  state: 'PENDING' | 'APPLIED' | 'OTHER';
  instruction: string;
  summary: string;
  operations: PlanOperation[];
  appliedAt: Date | null;
}

export interface PageBlockView {
  id: string;
  type: string;
  text: string;
  createdAt: Date;
}

export type FollowUpResolution =
  | {
      kind: 'SENTENCE';
      instruction: string;
      understood: string;
      replaces?: string;
      pageId?: string;
    }
  | { kind: 'DISCARD'; generationId: string; message: string }
  | { kind: 'ASK'; message: string };

const ASK_WHICH =
  'Mình chưa biết "nó" là block nào. Hãy ghi rõ tên block, ví dụ: xoá to-do Gọi khách.';
const NO_DRAFT_WAITING =
  'Không có bản nháp nào đang chờ. Muốn bỏ thay đổi đã áp dụng, hãy ghi: hoàn tác.';
export const discardedMessage = (summary: string): string =>
  `Đã bỏ bản nháp: ${summary}`;
export const DRAFT_NOT_APPLIED =
  'Bản nháp trước chưa được áp dụng. Hãy bấm Apply trước, hoặc ghi rõ việc cần làm.';
const APPLY_TOLERANCE_MS = 60_000;

export const quote = (text: string): string => `"${text.replace(/"/gu, '')}"`;
export const listed = (texts: string[]): string =>
  texts.map(quote).join(' và ');

function targets(
  turn: PreviousTurn,
  blocks: PageBlockView[],
): { id: string; type: string; text: string }[] | null {
  const found: { id: string; type: string; text: string }[] = [];
  for (const operation of turn.operations) {
    if (operation.type === 'INSERT_BLOCKS') {
      for (const inserted of operation.blocks ?? []) {
        const text = inserted.content?.text?.trim();
        if (!text || !turn.appliedAt) return null;
        const at = turn.appliedAt.getTime();
        const match = blocks.find(
          (block) =>
            block.text.trim() === text &&
            !found.some((item) => item.id === block.id) &&
            block.createdAt.getTime() >= at - APPLY_TOLERANCE_MS &&
            block.createdAt.getTime() <= at + 5_000,
        );
        if (!match) return null;
        found.push(match);
      }
    } else if (
      operation.type === 'SET_BLOCK_TEXT' ||
      operation.type === 'SET_TODO_CHECKED'
    ) {
      const block = blocks.find((item) => item.id === operation.blockId);
      if (!block) return null;
      found.push(block);
    } else {
      return null;
    }
  }
  return found.length ? found : null;
}

export function resolveFollowUp(
  followUp: FollowUp,
  turn: PreviousTurn | null,
  blocks: PageBlockView[],
): FollowUpResolution {
  if (followUp.verb === 'MORE') {
    const texts = (turn?.operations ?? [])
      .flatMap((operation) => operation.blocks ?? [])
      .map((block) => block.content?.text)
      .filter((text): text is string => !!text);
    const example = texts.length
      ? ` Lượt trước đã thêm: ${texts.slice(0, 3).join(', ')}.`
      : '';
    return {
      kind: 'ASK',
      message: `Bạn muốn thêm việc gì? Hãy ghi rõ, ví dụ: thêm to-do Gửi báo cáo.${example}`,
    };
  }
  if (followUp.verb === 'DISCARD' && turn?.state !== 'PENDING')
    return { kind: 'ASK', message: NO_DRAFT_WAITING };
  if (!turn || turn.state === 'OTHER')
    return { kind: 'ASK', message: ASK_WHICH };

  if (turn.state === 'PENDING') {
    if (followUp.verb === 'DELETE' || followUp.verb === 'DISCARD')
      return {
        kind: 'DISCARD',
        generationId: turn.generationId,
        message: discardedMessage(turn.summary),
      };
    if (followUp.verb === 'EDIT' && followUp.newText) {
      const inserted = turn.operations
        .filter((operation) => operation.type === 'INSERT_BLOCKS')
        .flatMap((operation) => operation.blocks ?? [])
        .map((block) => block.content?.text?.trim())
        .filter((text): text is string => !!text);
      const old = inserted.length === 1 ? inserted[0] : null;
      const at = old
        ? turn.instruction.toLowerCase().indexOf(old.toLowerCase())
        : -1;
      if (old && at >= 0)
        return {
          kind: 'SENTENCE',
          instruction:
            turn.instruction.slice(0, at) +
            followUp.newText +
            turn.instruction.slice(at + old.length),
          understood: old,
          replaces: turn.generationId,
        };
    }
    return { kind: 'ASK', message: DRAFT_NOT_APPLIED };
  }

  const deletes = turn.operations.filter(
    (operation) => operation.type === 'DELETE_BLOCK',
  );
  if (followUp.verb === 'UNDO' && deletes.length) {
    return {
      kind: 'ASK',
      message:
        'Để khôi phục các block vừa xoá, hãy bấm Hoàn tác (Undo) ở bản nháp vừa áp dụng.',
    };
  }
  const found = targets(turn, blocks);
  if (!found) return { kind: 'ASK', message: ASK_WHICH };
  const texts = found.map((block) => block.text);
  const understood = texts.join(', ');

  switch (followUp.verb) {
    case 'DELETE':
      return {
        kind: 'SENTENCE',
        instruction: `xoá ${listed(texts)}`,
        understood,
      };
    case 'EDIT':
      if (found.length !== 1 || !followUp.newText)
        return {
          kind: 'ASK',
          message: `Lượt trước có ${found.length} block (${understood}). Bạn muốn sửa block nào?`,
        };
      return {
        kind: 'SENTENCE',
        instruction: `sửa ${quote(texts[0])} thành ${quote(followUp.newText)}`,
        understood,
      };
    case 'TICK':
    case 'UNTICK': {
      if (found.some((block) => block.type !== 'TODO'))
        return { kind: 'ASK', message: 'Chỉ tích / bỏ tích được to-do.' };
      const verb = followUp.verb === 'TICK' ? 'tích' : 'bỏ tích';
      return {
        kind: 'SENTENCE',
        instruction: `${verb} ${listed(texts)}`,
        understood,
      };
    }
    case 'UNDO': {
      const operation = turn.operations[0];
      if (turn.operations.every((op) => op.type === 'INSERT_BLOCKS'))
        return {
          kind: 'SENTENCE',
          instruction: `xoá ${listed(texts)}`,
          understood,
        };
      if (
        turn.operations.length === 1 &&
        operation.type === 'SET_BLOCK_TEXT' &&
        operation.oldText
      )
        return {
          kind: 'SENTENCE',
          instruction: `sửa ${quote(texts[0])} thành ${quote(operation.oldText)}`,
          understood,
        };
      if (turn.operations.every((op) => op.type === 'SET_TODO_CHECKED')) {
        const checked = turn.operations[0].checked;
        return {
          kind: 'SENTENCE',
          instruction: `${checked ? 'bỏ tích' : 'tích'} ${listed(texts)}`,
          understood,
        };
      }
      return { kind: 'ASK', message: ASK_WHICH };
    }
    default:
      return { kind: 'ASK', message: ASK_WHICH };
  }
}
