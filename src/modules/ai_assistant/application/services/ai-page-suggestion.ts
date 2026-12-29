import { foldInstruction } from './ai-instruction-evidence';

const words = (text: string): ReadonlySet<string> => new Set(text.split(' '));

const POLITE =
  'toi minh em ban ai giup voi di nhe nha a cho duoc khong oi hay luon';
const SUGGEST_WORDS = words(
  `neu muon can nen co the them bo sung cac nhung mot so vai may nhiem vu cong viec dau muc to-do todo task tasks nua moi khac vao o trong trang nay do thi la gi nao goi y de xuat con ${POLITE}`,
);
const SUGGEST_VERB = /\b(?:them|bo sung)\b/u;
const SUGGEST_ASK = /\b(?:gi|nao|goi y|de xuat)\b/u;
const SUGGEST_EN =
  /^what (?:else )?(?:tasks? )?(?:should|can|could) (?:i|we) add(?: (?:to|here).*)?$/u;

const ADD_WORDS = words(
  `them bo sung het tat ca toan bo cac nhung may viec nhiem vu cong muc cai goi y do nay tren kia vua roi vao trang day ho ${POLITE}`,
);
const ADD_START = /^(?:(?:hay|giup|ban|nho) )*(?:them|bo sung)\b/u;
const ADD_POINTS =
  /\b(?:vao|het|tat ca|toan bo|do|nay|tren|kia|goi y|luon|giup|ho)\b/u;
const ADD_EN =
  /^(?:please )?add (?:them|these|those|all)(?: all)?(?: (?:to|into) (?:the|this|that) page)?$/u;

const fold = (instruction: string): string =>
  foldInstruction(instruction)
    .replace(/[.,!?]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();

const onlyUses = (text: string, allowed: ReadonlySet<string>): boolean =>
  text.split(' ').every((word) => allowed.has(word));

export function asksForSuggestedTodos(instruction: string): boolean {
  const text = fold(instruction);
  return (
    SUGGEST_EN.test(text) ||
    (SUGGEST_VERB.test(text) &&
      SUGGEST_ASK.test(text) &&
      !asksToAddSuggestedTodos(instruction) &&
      onlyUses(text, SUGGEST_WORDS))
  );
}

export function asksToAddSuggestedTodos(instruction: string): boolean {
  const text = fold(instruction);
  return (
    ADD_EN.test(text) ||
    (ADD_START.test(text) && ADD_POINTS.test(text) && onlyUses(text, ADD_WORDS))
  );
}

export function namesThisPage(instruction: string): boolean {
  return /\b(?:trang nay|this page|here)\b/u.test(fold(instruction));
}

export function addSuggestedTodosSentence(
  todos: readonly string[],
  pageTitle: string | null,
): string {
  const page =
    pageTitle?.trim() && !/["\r\n]/u.test(pageTitle)
      ? `"${pageTitle.trim()}"`
      : 'này';
  return `thêm checklist gồm ${todos.map((todo) => `"${todo}"`).join(', ')} vào trang ${page}`;
}
