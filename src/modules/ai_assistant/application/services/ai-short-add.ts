import { foldInstruction, stripCommandPrefix } from './ai-instruction-evidence';
import {
  admittedModificationKind,
  startsWithInsertObject,
} from './ai-modification-operation.policy';
import { vocabularyPattern } from './ai-vi-vocabulary-words';

const POLITE_TAIL = new RegExp(
  `(?:[\\s,.!]+${vocabularyPattern('tail', 'loose_tail')})*[\\s,.!]*$`,
  'u',
);
const SHORT_ADD =
  /^(?:thêm|them|chèn|chen|bổ sung|bo sung)\s+(?<content>.+)\s+(?:vào|vao|vô|vo)\s+(?<target>.+)$/iu;
const NEED =
  /^(?:(?:mình|minh|tôi|toi|em)\s+)?(?:cần|can|phải|phai|muốn|muon|nhớ|nho)\s+/iu;
const NOTE_DOWN =
  /^(?:note|ghi)(?:\s+(?:lại|lai|nhớ|nho))?\s+(?!(?:chú|chu|thêm|them)\s)/iu;
const TASK_VERBS = [
  'mua',
  'gọi',
  'gửi',
  'đặt',
  'nộp',
  'họp',
  'hẹn',
  'gặp',
  'trả',
  'đóng',
  'lấy',
  'in',
  'giao',
  'nhận',
  'làm',
  'học',
  'ôn',
  'đọc',
  'tập',
  'dọn',
  'rửa',
  'giặt',
  'lau',
  'nấu',
  'sửa',
  'chuẩn bị',
  'kiểm tra',
  'thanh toán',
  'gia hạn',
  'đăng ký',
];
const taskVerb = (verbs: readonly string[]): RegExp =>
  new RegExp(`^(?:${verbs.join('|')})\\s+(?<object>.+)$`, 'iu');
const TASK_MARKED = taskVerb(TASK_VERBS);
const TASK_UNMARKED = taskVerb(TASK_VERBS.map(foldInstruction));
const NOT_A_TASK =
  /\?|\b(?:la gi|the nao|nhu nao|lam sao|tai sao|vi sao|bao nhieu|khi nao|o dau|co nen)\b|^(?:dat (?:ten|bang|anh|icon|bia|tieu de)|lam (?:gon|cho|lai|ngan)|sua) |\bthanh\b|\b(?:ghi|note|them|dua|cho|luu) (?:vao|vo) |\b(?:vao|vo) (?:(?:mot )?(?:trang|page) moi|phan|muc|dau|cuoi)\b/u;
const CALL_OUT = /^(?:(?:ê|này|à|ừ|alo|hey|bạn ơi)[\s,]+)+/iu;
const HELPER =
  /^(?:(?:giúp|giup|cho)\s+(?:mình|minh|tôi|toi)|(?:giùm|gium|dùm|dum|hộ|ho)\s+(?:mình|minh|tôi|toi|em))(?:\s+(?:với|voi))?\s+(?=\S)/iu;
const THING = /^(?:(?:cái|cai)\s+)?(?:vụ(?!\s+(?:án|mùa))|việc)\s+(?=\S)/iu;
const THIS_PAGE = /^(?:nay|hien tai|dang mo)(?:\s|$)/u;
const THE_PAGE = /^(?:cái|cai)\s+(?=(?:trang|page)\s)/iu;
const PAGE_TARGET = /^(?:trang|page)\s/u;
const TABLE_TARGET = /^(?:bang|database|table)(?:\s|$)/u;
const TODO_WORD =
  /^(?<count>(?:(?:một|mot|cái|cai|các|cac|những|nhung|\d+)\s+)*)(?:ô\s+checkbox|checkbox|check\s+box|ô\s+tích|o\s+tich|ô\s+đánh\s+dấu|block)(?:\s+(?<rest>.+))?$/iu;

const NOT_A_TODO = [
  'check list',
  'ảnh',
  'hình',
  'icon',
  'emoji',
  'biểu tượng',
  'cover',
  'file',
  'tệp',
  'video',
  'link',
  'liên kết',
  'đường dẫn',
  'bình luận',
  'comment',
  'cột',
  'thuộc tính',
  'nhãn',
  'tag',
  'thẻ',
  'màu',
  'mẫu',
  'template',
  'thành viên',
  'người dùng',
  'người xem',
  'người sửa',
  'quyền',
  'biểu đồ',
  'chart',
  'trang',
  'page',
  'bảng',
  'database',
  'cơ sở dữ liệu',
  'gì',
  'nó',
  'chúng',
  'đó',
  'này',
  'cái đó',
  'cái này',
  'mấy cái',
  'các việc',
  'những việc',
  'vài việc',
  'ý tưởng',
];
const notATodo = (words: readonly string[]): RegExp =>
  new RegExp(
    `^(?:(?:một|mot|cái|cai|các|cac|những|nhung|vài|vai|\\d+)\\s+)*(?:${words.join('|')})(?![\\p{L}\\p{N}])`,
    'u',
  );
const NOT_A_TODO_MARKED = notATodo(NOT_A_TODO);
const NOT_A_TODO_UNMARKED = notATodo(NOT_A_TODO.map(foldInstruction));

function isNotATodo(content: string): boolean {
  const text = content.toLowerCase();
  return (
    text === foldInstruction(content) ? NOT_A_TODO_UNMARKED : NOT_A_TODO_MARKED
  ).test(text);
}

export interface ShortAdd {
  exactTitleOnly: boolean;
  sentence: string;
  target: string | null;
  namesKind: boolean;
}

function withKind(content: string): string | null {
  const todo = TODO_WORD.exec(content);
  if (todo?.groups) {
    const { count, rest } = todo.groups;
    if (rest && startsWithInsertObject(rest)) return null;
    return [count.trim(), 'to-do', rest].filter(Boolean).join(' ');
  }
  if (startsWithInsertObject(content)) return content;
  return isNotATodo(content) ? null : `to-do ${content}`;
}

function withAddVerb(text: string): { text: string; bare: boolean } | null {
  if (SHORT_ADD.test(text)) return { text, bare: false };
  if (NOT_A_TASK.test(foldInstruction(text))) return null;
  const wish = text.replace(NEED, '');
  const noted = wish.replace(NOTE_DOWN, '');
  if (noted !== wish) return { text: `thêm ${noted}`, bare: false };
  const task = (
    wish === foldInstruction(wish) ? TASK_UNMARKED : TASK_MARKED
  ).exec(wish);
  if (!task?.groups || startsWithInsertObject(task.groups.object)) return null;
  return { text: `thêm ${wish}`, bare: true };
}

export function readShortAdd(instruction: string): ShortAdd | null {
  const typed = instruction.normalize('NFC').replace(/\s+/gu, ' ').trim();
  const text = typed.replace(CALL_OUT, '');
  const folded = foldInstruction(text);
  if (folded.length !== text.length) return null;
  const tail = POLITE_TAIL.exec(folded)?.index ?? text.length;
  const end = /nhà/iu.test(text.slice(tail)) ? text.length : tail;
  const start = folded.length - stripCommandPrefix(folded).length;
  const command = text.slice(start, end);
  const add = withAddVerb(command);
  if (!add) return null;
  const match = SHORT_ADD.exec(add.text);
  if (!match?.groups) return null;
  const content = match.groups.content
    .replace(HELPER, '')
    .replace(THING, 'việc ');
  const target = match.groups.target.replace(THE_PAGE, '');
  const reworded =
    text !== typed ||
    add.text !== command ||
    content !== match.groups.content ||
    target !== match.groups.target;
  const named = withKind(content);
  if (!named) return null;
  const explicit = PAGE_TARGET.test(foldInstruction(target));
  if (TABLE_TARGET.test(foldInstruction(target))) return null;
  if (explicit && named === content && !reworded) return null;
  const name = explicit ? target.replace(/^\S+\s+/u, '') : target;
  const sentence = `thêm ${named} vào trang ${name}`;
  if (
    (explicit &&
      !reworded &&
      admittedModificationKind(text, [name]) !== null) ||
    (add.text !== command &&
      admittedModificationKind(command, [name]) !== null) ||
    admittedModificationKind(sentence, [name]) !== 'INSERT'
  )
    return null;
  return {
    exactTitleOnly: add.bare && !explicit,
    sentence,
    target:
      explicit && (!reworded || THIS_PAGE.test(foldInstruction(name)))
        ? null
        : name,
    namesKind: named === content && !reworded,
  };
}
