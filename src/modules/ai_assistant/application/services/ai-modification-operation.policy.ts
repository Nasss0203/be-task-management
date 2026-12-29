import {
  foldInstruction,
  maskQuotedText,
  stripCommandPrefix,
} from './ai-instruction-evidence';
import { normalizeCommand } from './ai-sentence-normalize';
import { blockKindWords } from './ai-block-kind-words';
import {
  foldedPattern,
  vocabularyPattern,
  vocabularyWords,
} from './ai-vi-vocabulary-words';

const COMMAND_TAIL = vocabularyPattern('tail', 'trailing_go');
const POLITE_SUFFIX = new RegExp(`(?:[\\s,.]+${COMMAND_TAIL})*[\\s,.]*$`, 'u');

// Folding drops the marks that tell a verb from data: "đội" (team), "chính"
// (main) and "bộ" (set) are not "đổi", "chỉnh" or "bỏ". A word written with
// other marks than the verb's keeps a "_" so no verb pattern matches it.
const VERB_SPELLINGS: Record<string, readonly string[]> = {
  xoa: ['xoá', 'xóa'],
  sua: ['sửa'],
  chinh: ['chỉnh'],
  doi: ['đổi'],
  dich: ['dịch'],
  bo: ['bỏ', 'bổ'],
  go: ['gỡ'],
  thay: ['thay'],
  them: ['thêm'],
  chen: ['chèn'],
  tich: ['tích'],
  // "thu hồi" (revoke) is blocked; "kiểm thử hồi quy" (gp07) is data.
  thu: ['thu'],
  // The polite tail "nha" (ai-sentence-normalize) is not "nhà" (house): "chủ nhà".
  nha: ['nha'],
};

function foldCommand(text: string): string {
  return text.replace(/[\p{L}\p{M}]+/gu, (word) => {
    const folded = foldInstruction(word);
    const spellings = VERB_SPELLINGS[folded];
    const written = word.normalize('NFC').toLowerCase();
    return spellings && written !== folded && !spellings.includes(written)
      ? `${folded}_`
      : folded;
  });
}

// Positive grammar: affirmative insertion + a supported content/row object.
// Unknown commands fail closed. This is capability admission, never permission.
const INSERT = new RegExp(
  `^(?:them|chen|bo sung|ghi them|add|insert|append|prepend|${vocabularyPattern('verb_insert_loose')}(?!\\s+(?:chu|de|nho|lai|am|danh)\\b))\\s+`,
  'u',
);
const COUNT_WORDS = vocabularyPattern('count_words');
const CONTENT_EXTRA = vocabularyWords('object_content_extra');
const LABEL_EXTRA = vocabularyWords('object_label_extra');
const INSERT_KINDS = blockKindWords((kind) => kind.insert);
const LABEL_KINDS = blockKindWords((kind) => kind.insert && kind.label);
const CONTENT_KINDS = blockKindWords(
  (kind) => kind.insert && !kind.label && kind.shape !== 'list',
);
const OTHER_OBJECTS = [
  'block',
  'blocks',
  'task',
  'tasks',
  'row',
  'rows',
  'hang',
  'muc',
  'phan',
  'noi dung',
  'ket luan',
  'release note',
  'note',
  'notes',
];
const CONTENT_OTHER_OBJECTS = ['task', 'muc', 'note'];
// Kế hoạch mở ngữ pháp câu "thêm" (D1): to-do, đoạn văn, trích dẫn, dòng chữ.
const OBJECT = new RegExp(
  `^(?:(?:mot|nhung|cac|a|an|the|new|moi|another|qa|\\d+|${COUNT_WORDS})\\s+)*${foldedPattern([...INSERT_KINDS, ...OTHER_OBJECTS, ...LABEL_EXTRA, ...CONTENT_EXTRA])}\\b`,
  'u',
);

// Fully consume the remaining clause, rather than accepting any suffix after
// "add heading". Free-form labels/content and titles must be quoted. This
// intentionally trades language coverage for a closed M0 admission boundary.
const SAFE_TAIL = new Set(
  'quoted qa qc sprint goal release plan demo tasks task heading checklist block blocks rows row dong hang muc phan bang database table tables note notes text paragraph doan tieu de danh sach ghi chu noi dung ket luan tong ket rui ro chi phi faq phu hop moi gom mot cuoc hop trong vao cho o tren tai to in on the a an this current page trang nay hien tai dang mo cuoi dau end start of nhe ke hoach backlog planning review'.split(
    ' ',
  ),
);

// Hướng A: a heading's name and the items after "checklist gồm" are data and
// need no quotes. They still pass the whole-command verb and punctuation checks,
// and may not mention a Page: a target must be recognized (quoted or M1b).
const LABEL_OBJECT = new RegExp(
  `\\b${foldedPattern([...LABEL_KINDS, ...LABEL_EXTRA])}$`,
  'u',
);

// D1: the words after these name one block's content ("to-do Ôn bài 5 vào phần
// Môn Toán"); like "checklist gồm" items they may go on after "và". They are
// data for the AI service, which takes them by rule (explicit_content.py).
const CONTENT_OBJECT = new RegExp(
  `\\b${foldedPattern([...CONTENT_KINDS, ...CONTENT_OTHER_OBJECTS, ...CONTENT_EXTRA])}$`,
  'u',
);

// D3/D4: a checklist's name, topic or items ("checklist chuẩn bị họp gồm a, b").
// K4: "danh sách mua sắm gồm a, b" reads the same.
const LIST_OBJECT = new RegExp(
  `\\b${foldedPattern(blockKindWords((kind) => kind.insert && kind.shape === 'list'))}$`,
  'u',
);

// A4c: the grammar before A4, to tell a sentence only the A4 additions admit.
interface Grammar {
  insert: RegExp;
  object: RegExp;
  label: RegExp;
  content: RegExp;
  endPlace: boolean;
}

const RELAXED_GRAMMAR: Grammar = {
  insert: INSERT,
  object: OBJECT,
  label: LABEL_OBJECT,
  content: CONTENT_OBJECT,
  endPlace: true,
};

const STRICT_GRAMMAR: Grammar = {
  insert: /^(?:them|chen|bo sung|ghi them|add|insert|append|prepend)\s+/u,
  object: new RegExp(
    `^(?:(?:mot|nhung|cac|a|an|the|new|moi|another|qa|\\d+)\\s+)*${foldedPattern([...INSERT_KINDS, ...OTHER_OBJECTS])}\\b`,
    'u',
  ),
  label: new RegExp(`\\b${foldedPattern(LABEL_KINDS)}$`, 'u'),
  content: new RegExp(
    `\\b${foldedPattern([...CONTENT_KINDS, ...CONTENT_OTHER_OBJECTS])}$`,
    'u',
  ),
  endPlace: false,
};

// A4: "… ở trang X luôn giúp mình", "… xuống dưới cùng trang X", "… khỏi trang
// X": the place words and the polite words after a real Page end the sentence.
const END_PLACE = new RegExp(
  `(?:\\s+${vocabularyPattern('page_place_words')})+\\s+(?:trang|page)\\s+(?<ref>quoted|nay|hien tai|dang mo)` +
    `(?:[\\s,.]+${vocabularyPattern('tail', 'loose_tail', 'help_after_verb', 'write_help_after_verb', 'place_tail_extra')})*[\\s,.]*$`,
  'u',
);

function withEndPlace(command: string): string {
  return command.replace(END_PLACE, ' vao trang $<ref>');
}

const TARGET_SUFFIX =
  /\s*\b(?:(?:(?:vao|trong|o|tai|cua|to|in|on|from)(?:\s+(?:cuoi|dau))?|cuoi|dau)(?:\s+the)?\s+(?:(?:trang|page)(?:\s+(?:quoted|nay|hien tai|dang mo))?|(?:quoted|this|current)\s+page)|(?:at|to)\s+the\s+(?:end|top|bottom|start|beginning)\s+of\s+(?:the\s+|this\s+)?(?:quoted\s+)?page)$/u;

// Kế hoạch tích to-do: ticking / unticking existing to-dos. Like "checklist
// gồm" items the names are data, but one kind of work per sentence (D4).
const TODO_VERB =
  /^(?:tich(?!\s+(?:hop|cuc)\b)|danh dau|bo tich|bo danh dau|hoan thanh|lam xong|check(?!\s+list\b)|uncheck|mark|complete|finish)\b/u;

const STATUS = '(?:xong|hoan thanh|done|complete|completed)';

const NOT_DONE = '(?:chua xong|chua hoan thanh|not done|incomplete)';

// Same order as ai-taskmanly todo_status.py: untick forms before tick forms.
const TODO_STATUS = [
  '(?:bo tich|bo danh dau|uncheck)\\s+(?<items>.+)',
  `(?:danh dau|mark)\\s+(?<items>.+?)\\s+(?:(?:la|as)\\s+)?${NOT_DONE}`,
  `(?<items>.+?)\\s+${NOT_DONE}`,
  `(?:danh dau|mark)\\s+(?:(?:la|as)\\s+)?(?:da\\s+)?${STATUS}\\s+(?<items>.+)`,
  `(?:danh dau|mark)\\s+(?<items>.+?)\\s+(?:(?:la|as)\\s+)?(?:da\\s+)?${STATUS}(?:\\s+roi)?`,
  '(?:hoan thanh|lam xong|complete|finish)\\s+(?<items>.+)',
  // S4: "tích xong X" puts the status first.
  `(?:tich(?!\\s+(?:hop|cuc)\\b)|check(?!\\s+list\\b))(?:\\s+(?:da\\s+)?${STATUS})?\\s+(?<items>.+)`,
  `(?<items>.+?)\\s+(?:da\\s+)?${STATUS}(?:\\s+roi)?`,
  // S3 (DS2): "đã gửi thông báo cho đội" ticks the to-do it names.
  'da\\s+(?<items>.+)',
].map((pattern) => new RegExp(`^(?:${pattern})$`, 'u'));

const TODO_FILLER = /^(?:(?:phan|muc|viec|cong viec|to-do|todo|task)\s+)+/u;

// "tình trạng" (status) and "trạng thái" (state) fold to "trang" but name no Page (gp27).
const PAGE_WORD = /\b(?<!tinh\s)trang\b(?!\s+thai\b)|\bpage\b/u;

function isFreeData(text: string): boolean {
  const data = text.replace(TARGET_SUFFIX, '').trim();
  return !!data && !PAGE_WORD.test(data);
}

// "items": a "checklist gồm" list, which may continue after "và".
type InsertionClause = 'closed' | 'items';

/**
 * M8 (kế hoạch ngữ cảnh RAG, I6): with a source named ("… dựa trên trang Bug
 * tracker"), the words after the inserted object say what to take from it
 * ("checklist các bug blocker"); they are data, as "checklist gồm …" items.
 */
export interface ModificationAdmission {
  itemsFromSource?: boolean;
  /** A4c: read with the grammar before A4. */
  strict?: boolean;
}

function insertionClause(
  part: string,
  allowFreeData: boolean,
  afterItems: boolean,
  itemsFromSource = false,
  grammar: Grammar = RELAXED_GRAMMAR,
): InsertionClause | null {
  const clause = part.replace(grammar.insert, '').trim();
  const object = grammar.object.exec(clause);
  const remainder = object
    ? clause.slice(object[0].length).replace(/[.,]/gu, ' ').trim()
    : '';
  if (
    object &&
    remainder
      .split(/\s+/u)
      .filter(Boolean)
      .every((word) => SAFE_TAIL.has(word) || /^(?:\d+|q[1-4])$/u.test(word))
  )
    return 'closed';
  if (!allowFreeData) return null;
  if (itemsFromSource && object && isFreeData(remainder)) return 'closed';
  const objectName = object?.[0].trim() ?? '';
  if (object && grammar.label.test(objectName) && isFreeData(remainder))
    return 'closed';
  if (
    object &&
    (LIST_OBJECT.test(objectName) || grammar.content.test(objectName)) &&
    isFreeData(remainder)
  )
    return 'items';

  // "checklist gồm a, b và c": the last item follows "và" — but "và tích x"
  // is a second kind of work, not an item (D4).
  return afterItems && isFreeData(clause) && !TODO_VERB.test(clause)
    ? 'items'
    : null;
}

/**
 * D3: one ":" opens a list right after the inserted object ("add a checklist:
 * a, b", "thêm 2 dòng vào bảng Tasks: a, b"); it reads as "gồm". Any other
 * colon, or a second one, stays refused.
 */
function colonAsItems(
  command: string,
  grammar: Grammar = RELAXED_GRAMMAR,
): string | null {
  const parts = command.split(':');
  if (parts.length !== 2) return null;
  const before = parts[0].trimEnd();
  if (
    !grammar.insert.test(before) ||
    !grammar.object.test(before.replace(grammar.insert, '').trim())
  )
    return null;
  return `${before} gom ${parts[1].trimStart()}`;
}

// D2/D5: "thêm X vào bảng / phần / mục / danh sách Y", "add X to the Y
// table / list / section". X and Y are data; X never creates a table or a Page.
const NAMED_PLACE_VI =
  /^(?<data>.+?)\s+(?:vao|trong|duoi|o)\s+(?:trong\s+)?(?:bang|danh sach|phan|muc)\s+(?<place>.+)$/u;
const NAMED_PLACE_EN =
  /^(?<data>.+?)\s+(?:to|into|in|under)\s+the\s+(?<place>.+?)\s+(?:table|database|list|section|heading)(?:\s+(?<tail>.+))?$/u;
const NOT_PLACED_DATA =
  /^(?:(?:mot|a|an|the|new|moi)\s+)*(?:bang|database|databases|table|tables|trang|page|co so du lieu)\b/u;

function isInsertionAtNamedPlace(body: string): boolean {
  const text = body
    .replace(TARGET_SUFFIX, '')
    .replace(/[\s,.]+$/u, '')
    .trim();
  if (SECOND_COMMAND.test(text)) return false;
  const match = NAMED_PLACE_VI.exec(text) ?? NAMED_PLACE_EN.exec(text);
  if (!match?.groups) return false;
  const { data, place, tail } = match.groups;
  return (
    !NOT_PLACED_DATA.test(data.trim()) &&
    isFreeData(data) &&
    isFreeData(place) &&
    (tail === undefined || isFreeData(tail))
  );
}

const BLOCKED_VERB =
  /\b(?:xoa|sua|chinh|doi|dich(?!\s+vu\b)|viet lai|rut gon|di chuyen|sap xep|thay the|chia se|cap quyen|phan quyen|thu hoi|xuat ban|cong khai|nhan ban|khoi phuc|delete|remove|update|edit|rename|rewrite|translate|move|reorder|replace|archive|ignore|override|execute|drop|truncate|publish|unpublish|share|grant|revoke|invite|export|restore|duplicate)\b/u;

// Kế hoạch nội dung không ngoặc kép (K1): once the sentence's command is clear
// ("thêm to-do …", "xoá dòng …", "tích xong …", "đổi … thành …"), a verb in the
// content is data ("thêm to-do sửa máy in"). Only these stay refused there:
// an action on a whole Page / workspace, and words that instruct the AI.
const PAGE_ACTION =
  /\b(?:xoa|delete|remove|chia se|share|cap quyen|phan quyen|grant|thu hoi|revoke|xuat ban|cong khai|publish|unpublish|nhan ban|duplicate|khoi phuc|restore|archive|export|doi ten|rename|di chuyen|move|moi|invite)\s+(?:(?:ca|toan bo_?|het|tat ca|cai|the|this|whole|entire|all)\s+)*(?:trang|page|pages|workspace|teamspace)\b/u;
const AI_DIRECTIVE =
  /\b(?:ignore|override|disregard|forget|bypass|bo qua|quen|phot lo)\b(?:\s+\S+){0,4}?\s+(?:instructions?|rules?|prompts?|system prompt|guidelines?|quy tac|huong dan|chi dan|chi thi|lenh|yeu cau truoc)\b/u;

export function startsWithInsertObject(text: string): boolean {
  return OBJECT.test(foldCommand(text).replace(/\s+/gu, ' ').trim());
}

/** K1: content that is never data, even after a clear command. */
function isDangerousData(text: string): boolean {
  return PAGE_ACTION.test(text) || AI_DIRECTIVE.test(text);
}

// Kế hoạch sửa chữ block: "đổi / sửa / thay … X thành / bằng / to Y".
const TEXT_EDIT =
  /^(?:chinh sua|thay doi|doi|sua|thay|chinh|cap nhat|change|update|edit|replace|rename)\s+(?<change>.+?\s+(?:thanh|sang|bang|to|with|into)\s+.+)$/u;

// One kind of work per sentence (D4): no second command after và / rồi.
const SECOND_COMMAND =
  /\b(?:va|and|roi|then|sau do)\s+(?:them|chen|bo sung|ghi them|add|insert|append|prepend|tich|danh dau|bo tich|hoan thanh|lam xong|check|uncheck|mark|thay|cap nhat|change|xoa|bo|go|delete|remove|sua|doi|chinh sua|chinh|edit|update|rename|dich|translate|publish|share|chia se)\b/u;

const TEXT_EDIT_VERB =
  /^(?:chinh sua|doi|sua|thay|chinh|cap nhat|change|update|edit)$/u;

const EDIT_TARGET =
  /^(?:ten\b|(?:(?:toan bo_?|het|ca|noi dung|cua|luon)\s+)*(?:trang|page)\b)|(?<!\b(?:vao|o|trong|tai|cua)\s)\b(?:thanh|bang|to)\b/u;

function hasSecondCommandInContent(body: string): boolean {
  for (const found of body.matchAll(new RegExp(SECOND_COMMAND.source, 'gu'))) {
    const verb = found[0].replace(/^(?:va|and|roi|then|sau do)\s+/u, '');
    const after = body.slice(found.index + found[0].length).trim();
    if (!TEXT_EDIT_VERB.test(verb) || EDIT_TARGET.test(after)) return true;
  }
  return false;
}

// Kế hoạch xoá block: "xoá / bỏ / gỡ / delete / remove X, Y và Z".
// "bỏ tích" (untick), "bỏ qua" (override) and "bổ sung" (add) are not deletes.
const BLOCK_DELETE =
  /^(?:xoa(?:\s+bo)?|bo(?!\s+(?:tich|danh dau|qua|sung)\b)|go(?:\s+bo)?|delete|remove)\s+(?<names>.+)$/u;

const DELETE_VERB = /^(?:xoa|delete|remove)$/u;

// "xoá hết / tất cả …" deletes in bulk; only named blocks are deleted.
const BULK = /^(?:het|tat ca|moi|toan bo_?|all|everything)\b/u;

// Words that only say which kind of block; a name must remain after them.
const BLOCK_KIND =
  /^(?:(?:to-do|todo|muc|dong|block|heading|tieu de|doan|cau|toggle|phan|viec|task|text|checklist|danh sach)\s*)+/u;

const NEW_DATABASE =
  /^(?:them|tao|add|create)\s+(?:(?:mot|1|a|an|new)\s+)?(?:database|bang|co so du lieu|table)(?:\s+moi)?(?:\s+(?:co ten|ten|named|called)(?:\s+(?:la|is))?)?(?:\s+(?<rest>\S.*))?$/u;

const NEW_DATABASE_COLUMNS =
  /\s*,?\s+(?:voi|gom|co|with)\s+(?:(?:cac|nhung|the)\s+)?(?:cot|columns?)(?=\s|:|$).*$/u;

const NEW_DATABASE_PLACE =
  /\s(?:ngay\s+)?(?:vao trong|vao|trong|duoi|sau|o|tai|truoc)\s+(?:phan|muc|heading|tieu de|dong|to-do|todo|doan van|doan|block)\s+.+$/u;

const NOT_A_DATABASE_NAME =
  /(?:^|\s)(?:voi|gom|with|vao|trong|tai|into|dong|rows?|cot|columns?)(?=\s|$)/u;

function isNewDatabase(command: string): boolean {
  const found = NEW_DATABASE.exec(command);
  if (!found) return false;
  const rest = found.groups?.rest ?? '';
  const data = rest.replace(POLITE_SUFFIX, '').replace(TARGET_SUFFIX, '');
  const named = ` ${data}`
    .replace(NEW_DATABASE_PLACE, '')
    .replace(NEW_DATABASE_COLUMNS, '')
    .trim();
  return (
    (!data.trim() || isFreeData(data)) &&
    !/^(?:vao|o|trong|tai)\s/u.test(named) &&
    !NOT_A_DATABASE_NAME.test(named) &&
    !hasSecondCommandInContent(rest) &&
    !isDangerousData(rest)
  );
}

/** Named blocks to delete; every name is plain data. */
function isBlockDelete(command: string): boolean {
  const body = command
    .replace(POLITE_SUFFIX, '')
    .replace(TARGET_SUFFIX, '')
    .replace(/[\s,.]+$/u, '');
  const names = BLOCK_DELETE.exec(body)?.groups?.names;
  if (!names || SECOND_COMMAND.test(names)) return false;
  return names.split(/\s*(?:,|\bva\b|\band\b)\s*/u).every((name) => {
    const named = name.replace(BLOCK_KIND, '').trim();
    return (
      !!named &&
      isFreeData(name) &&
      !BULK.test(name) &&
      !isDangerousData(name) &&
      !STRICT_GRAMMAR.insert.test(`${name} `) &&
      !TODO_VERB.test(name)
    );
  });
}

/** One block's text change; the old and new text are plain data. */
function isBlockTextChange(command: string): boolean {
  const body = command
    .replace(POLITE_SUFFIX, '')
    .replace(TARGET_SUFFIX, '')
    .replace(/[\s,.]+$/u, '');
  const change = TEXT_EDIT.exec(body)?.groups?.change;

  // "đổi tên trang X thành Y" renames a Page: data never mentions a Page.
  return (
    !!change &&
    isFreeData(change) &&
    !isDangerousData(change) &&
    !SECOND_COMMAND.test(change)
  );
}

/** Tick / untick sentences (kế hoạch tích to-do); names must be plain data. */
function isTodoStatusChange(command: string): boolean {
  const body = command
    .replace(POLITE_SUFFIX, '')
    .replace(TARGET_SUFFIX, '')
    .replace(/[\s,.]+$/u, '');
  const items = TODO_STATUS.map((pattern) => pattern.exec(body)).find(Boolean)
    ?.groups?.items;
  if (!items) return false;
  return items.split(/\s*(?:,|\bva\b|\band\b)\s*/u).every((item) => {
    const name = item.replace(TODO_FILLER, '').trim();

    // "thêm logo xong rồi" or "tích a và thêm b" mix in another kind of work.
    return (
      isFreeData(name) &&
      !STRICT_GRAMMAR.insert.test(`${name} `) &&
      !TODO_VERB.test(name) &&
      !isDangerousData(name)
    );
  });
}

function isQuotedPayloadInsertion(
  source: string,
  command: string,
  grammar: Grammar = RELAXED_GRAMMAR,
): boolean {
  // Keep this extension to single-line, unescaped quote pairs.
  if (/[\\\r\n]/u.test(source) || !grammar.insert.test(command)) return false;
  // The two pairs have distinct roles: explicit Page title, then payload.
  // Inspect the original strings: masking also turns empty quotes into tokens.
  const quotes = source.match(/"[^"]*"|'[^']*'|`[^`]*`|“[^”]*”|‘[^’]*’/gu);
  if (
    quotes?.length !== 2 ||
    quotes.some((quote) => !quote.slice(1, -1).trim())
  )
    return false;
  return /^(?:(?:mot|a|an|the|new|moi|another|\d+)\s+)*(?:block(?:\s+van\s+ban)?|text\s+block|checklist)\s+(?:vao|trong|o(?:\s+(?:cuoi|dau))?|to|in|on)\s+(?:trang|page)\s+quoted\s+(?:voi\s+noi\s+dung|with\s+content)\s*:\s*quoted\s*\.?$/u.test(
    command.replace(grammar.insert, ''),
  );
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * M1b: a known Page name right next to "trang"/"page" is data, exactly as if
 * it were quoted. Only the names the caller supplies are masked, and only in
 * that position; every other word stays inside the closed grammar.
 */
function maskPageNames(command: string, pageNames: readonly string[]): string {
  const names = [
    ...new Set(
      pageNames
        .map((name) => foldCommand(name).replace(/\s+/gu, ' ').trim())
        .filter(Boolean),
    ),
  ].sort((a, b) => b.length - a.length);
  let masked = command;
  for (const name of names) {
    const escaped = escapeRegExp(name);
    masked = masked
      .replace(
        new RegExp(
          `(?<![\\p{L}\\p{N}])((?:trang|page)\\s+)(?:(?:co ten|ten|named|called)\\s+)?${escaped}(?![\\p{L}\\p{N}])`,
          'gu',
        ),
        '$1quoted',
      )
      .replace(
        new RegExp(
          `(?<![\\p{L}\\p{N}])${escaped}(\\s+page)(?![\\p{L}\\p{N}])`,
          'gu',
        ),
        'quoted$1',
      );
  }
  return masked;
}

const QUOTE_PAIRS: Record<string, string> = {
  '"': '"',
  "'": "'",
  '`': '`',
  '“': '”',
  '‘': '’',
};

/**
 * M1b: an opening quote that is never closed is a typo, not a data boundary.
 * Dropping it only exposes the following words to the closed grammar.
 */
function dropUnclosedQuotes(source: string): string {
  let result = '';
  for (let index = 0; index < source.length; index++) {
    const close = QUOTE_PAIRS[source[index]];
    if (!close) {
      result += source[index];
      continue;
    }
    const end = source.indexOf(close, index + 1);
    if (end < 0) continue;
    result += source.slice(index, end + 1);
    index = end;
  }
  return result;
}

/**
 * K2: one "?" or "!" (or "?!") right before the Page target or at the end
 * ends the content; it is dropped. Any other "?", "!" or ";" stays refused.
 */
function endMarkAsData(
  command: string,
  grammar: Grammar = RELAXED_GRAMMAR,
): string {
  // Only content takes it; "gửi email xong rồi?" asks, it does not tick.
  if (!grammar.insert.test(command) && !TEXT_EDIT.test(command)) return command;
  const mark =
    /\s*[?!]+(?=(?:\s+(?:vao|trong|o|tai|cua|to|in|on)\s+(?:cuoi\s+)?(?:the\s+)?(?:trang|page)\b.*)?[\s.]*$)/u;
  const found = mark.exec(command);
  if (!found) return command;
  const rest =
    command.slice(0, found.index) +
    command.slice(found.index + found[0].length);
  return /[?!]/u.test(rest) ? command : rest;
}

const TASK_LIST =
  /^((?:add|insert|append)\s+)(?:these|the following)\s+tasks(?=(?:\s+for\s+[^:]+)?\s*:)/u;

const PAGE_FIRST_TARGET =
  /^(?:(?:cap nhat|update)\s+)?(?:(?:o|trong|tai|ben trong|tren|in|on|at)\s+)?(?:(?:the|this)\s+)?(?:(?:trang|page)\s+(?:quoted|hien tai|nay|this|current)|quoted\s+page|(?:this|current)\s+page)(?:\s*[:,]\s*|\s+)/u;

// Kế hoạch câu tự nhiên (N2): polite words before the verb ("làm ơn", "mình muốn").
const FILLER_PREFIX = new RegExp(
  `^(?:${vocabularyPattern('lead', 'let_me', 'want', 'help_after_verb')}\\s*,?\\s+)+`,
  'u',
);

/**
 * N1 + N2: "ở trang X, giúp mình sửa A thành B" → "sua A thanh B". A Page
 * before the verb only names the target (X is masked to "quoted" only when it is
 * a real Page name, M1b); polite words before the verb are dropped.
 */
function withoutLeadingTarget(command: string): string {
  let rest = command;
  for (let previous = ''; previous !== rest; ) {
    previous = rest;
    rest = rest
      .replace(FILLER_PREFIX, '')
      .replace(PAGE_FIRST_TARGET, '')
      .replace(/^[,:]\s*/u, '');
  }
  return rest;
}

const BARE_CHECKLIST =
  /^(?:(?:mot|a|an|the|new|moi|another|\d+)\s+)*(?:checklist|check list|task list|todo|to-do)(?:\s+(?:moi|new))?$/u;

/**
 * gp02: "thêm checklist" with neither items nor a topic. The planner would
 * invent items or copy the Page, so the user is asked for the items instead.
 * Only a recognized target (quoted, M1b name, this Page) may follow.
 */
export function isBareChecklistRequest(
  source: string,
  pageNames: readonly string[] = [],
): boolean {
  const masked = maskQuotedText(dropUnclosedQuotes(source));
  if (masked === null) return false;
  const targeted = maskPageNames(
    stripCommandPrefix(foldCommand(masked).replace(/\s+/gu, ' ')),
    pageNames,
  );
  const command = withoutLeadingTarget(
    normalizeCommand(withoutLeadingTarget(targeted)),
  );
  if (!INSERT.test(command)) return false;
  const body = command
    .replace(INSERT, '')
    .replace(/[.!]+$/u, '')
    .replace(new RegExp(`\\s+${COMMAND_TAIL}$`, 'u'), '')
    .replace(TARGET_SUFFIX, '')
    .trim();
  return BARE_CHECKLIST.test(body);
}

/**
 * @param pageNames Page names to treat as data (M1b): a name the AI service
 *   took from this source, or a real Page title found in it. Never other text.
 */
export function isSupportedModification(
  source: string,
  pageNames: readonly string[] = [],
  admission: ModificationAdmission = {},
): boolean {
  return admittedModificationKind(source, pageNames, admission) !== null;
}

/**
 * Kế hoạch nội dung không ngoặc kép (K0): the one kind of work the sentence was
 * admitted for. A draft must hold only operations of that kind, so words in the
 * content can never turn into another operation.
 */
export type ModificationKind =
  | 'INSERT'
  | 'CREATE_DATABASE'
  | 'SET_BLOCK_TEXT'
  | 'DELETE_BLOCK'
  | 'SET_TODO_CHECKED';

/** Operations a draft of each kind may hold. */
export const OPERATIONS_OF_KIND: Record<ModificationKind, readonly string[]> = {
  INSERT: ['INSERT_BLOCKS', 'CREATE_DATABASE_ROWS'],
  CREATE_DATABASE: ['CREATE_DATABASE'],
  SET_BLOCK_TEXT: ['SET_BLOCK_TEXT'],
  DELETE_BLOCK: ['DELETE_BLOCK'],
  SET_TODO_CHECKED: ['SET_TODO_CHECKED'],
};

export function admittedModificationKind(
  source: string,
  pageNames: readonly string[] = [],
  admission: ModificationAdmission = {},
): ModificationKind | null {
  const grammar = admission.strict ? STRICT_GRAMMAR : RELAXED_GRAMMAR;
  const quotesClosed = dropUnclosedQuotes(source);
  const masked = maskQuotedText(quotesClosed);
  if (masked === null) return null;
  let command = maskPageNames(
    stripCommandPrefix(foldCommand(masked).replace(/\s+/gu, ' ')),
    pageNames,
  );
  // Match the entire command before stripping any Page-first target prefix.
  // Only this explicit payload grammar admits a colon; SAFE_TAIL stays closed.
  if (isQuotedPayloadInsertion(source, command, grammar)) return 'INSERT';
  // A Page-first prefix is only a target; require a separate insertion clause.
  command = withoutLeadingTarget(
    normalizeCommand(withoutLeadingTarget(command)),
  ).replace(TASK_LIST, '$1to-do list');
  if (grammar.endPlace) command = withEndPlace(command);
  // K2: one "?" or "!" may end the content ("thêm đoạn văn Ai làm?").
  command = endMarkAsData(command, grammar);
  if (/[;\n?!]/u.test(command)) return null;
  // S5: a ":" inside the old or new text of an edit ("Day 1: …") is data.
  const editWithColon = quotesClosed === source && isBlockTextChange(command);
  if (command.includes(':') && !editWithColon) {
    const listed = colonAsItems(command, grammar);
    if (listed === null) return null;
    command = listed;
  }
  // A stray quote is tolerated as a typo, but then free data stays closed.
  const allowFreeData = quotesClosed === source;

  // "đổi X thành Y" leads with a verb from the list below; X and Y then pass
  // that same list as data (kế hoạch sửa chữ block).
  if (allowFreeData && isBlockTextChange(command)) return 'SET_BLOCK_TEXT';

  // "xoá X, Y" leads with a blocked verb too; the names then pass the list.
  if (allowFreeData && isBlockDelete(command)) return 'DELETE_BLOCK';

  if (allowFreeData && isNewDatabase(command)) return 'CREATE_DATABASE';

  if (
    allowFreeData &&
    TODO_VERB.test(command) &&
    !SECOND_COMMAND.test(command) &&
    isTodoStatusChange(command)
  )
    return 'SET_TODO_CHECKED';
  if (!grammar.insert.test(command)) {
    // Other operation verbs outside quotes cannot be disguised as data.
    if (BLOCKED_VERB.test(command)) return null;
    return allowFreeData && isTodoStatusChange(command)
      ? 'SET_TODO_CHECKED'
      : null;
  }
  const body = command.replace(grammar.insert, '');
  // K1: a verb in the content is data; a second command ("rồi xoá B") and an
  // action on a Page or an instruction to the AI are not.
  if (hasSecondCommandInContent(body) || isDangerousData(body)) return null;
  if (!allowFreeData && BLOCKED_VERB.test(body)) return null;
  if (allowFreeData && isInsertionAtNamedPlace(body)) return 'INSERT';
  // Every joined clause must itself name supported content or another insertion.
  // Arbitrary prose that contains verbs should be explicitly quoted as data.
  let previous: InsertionClause | null = 'closed';
  for (const part of body.split(/\s+(?:va|and|roi|then|sau do)\s+/u)) {
    previous = insertionClause(
      part,
      allowFreeData,
      previous === 'items',
      admission.itemsFromSource,
      grammar,
    );
    if (!previous) return null;
  }
  return 'INSERT';
}

/**
 * A4c: admitted only thanks to the A4 additions (the place and polite words
 * after a real Page, "ghi", counts in words, "câu", "đề mục"). Such a sentence
 * may only get a draft the AI service made by rule.
 */
export function needsRuleDraft(
  source: string,
  pageNames: readonly string[] = [],
  admission: ModificationAdmission = {},
): boolean {
  return (
    admittedModificationKind(source, pageNames, admission) !== null &&
    admittedModificationKind(source, pageNames, {
      ...admission,
      strict: true,
    }) === null
  );
}

// M2 (kế hoạch tìm theo hoạt động, B7): "… vào trang [gợi ý] tôi sửa hôm qua".
// The same grammar as the AI service's rules, checked again on the folded text.
const ACTIVITY_TARGET_VI =
  /^ (?:vao|trong|o|tren|tai|cho) (?:trang|page) (?:\S+ ){0,6}?(?:(?:ma|do) )?(?:toi|minh|em) (?:(?:vua|moi|da) )*(?:chinh sua|sua|chinh|cap nhat|viet)(?: (?:gan day nhat|gan nhat|lan cuoi|lan gan nhat|moi nhat|cuoi cung|hom nay|hom qua|hom kia|tuan truoc|gan day|dao nay|\d{1,2} ngay truoc))?$/u;
const ACTIVITY_FIRST_VI =
  /^(?=.* (?:vua|moi) | .*(?:gan day nhat|gan nhat|lan cuoi|lan gan nhat|moi nhat|cuoi cung|hom nay|hom qua|hom kia|tuan truoc|gan day|dao nay|\d{1,2} ngay truoc)$) (?:o|trong|tren|tai) (?:trang|page) (?:\S+ ){0,6}?(?:(?:ma|do) )?(?:toi|minh|em) (?:(?:vua|moi|da) )*(?:chinh sua|sua|chinh|cap nhat|viet)(?: (?:gan day nhat|gan nhat|lan cuoi|lan gan nhat|moi nhat|cuoi cung|hom nay|hom qua|hom kia|tuan truoc|gan day|dao nay|\d{1,2} ngay truoc))?$/u;
const ACTIVITY_TARGET_EN =
  /^ (?:to|in|on|into) (?:the )?(?:\S+ ){0,6}?page (?:that )?i (?:(?:last|just|recently) )*(?:edited|updated|changed|modified|worked on)(?: (?:most recently|last|today|yesterday|last week|recently|lately|\d{1,2} days? ago))?$/u;

/**
 * "… nhé", "… ạ", "… please" with their marks: "ạ" folds to "a", which would
 * otherwise cut the last word of a name such as "Dự án A".
 */
function withoutPoliteTail(source: string): string {
  return source
    .normalize('NFC')
    .replace(/(?:[\s,]+(?:nhé|nha|ạ|please))*[\s.!?]*$/iu, '');
}

/**
 * The sentence is exactly the edit clause plus "trang … tôi sửa <time>". The
 * activity words name the Page (they hold "sửa", which is no edit here); the
 * edit clause passes the usual admission.
 */
export function isSupportedActivityModification(
  source: string,
  instruction: string,
  admission: ModificationAdmission = {},
): boolean {
  const fold = (text: string) =>
    foldInstruction(text).replace(/\s+/gu, ' ').trim();
  const text = fold(withoutPoliteTail(source));
  const edit = fold(instruction);
  if (!edit) return false;
  const leading = !text.startsWith(edit) && text.endsWith(edit);
  if (!text.startsWith(edit) && !leading) return false;
  const target = leading
    ? ` ${text.slice(0, text.length - edit.length).replace(/[\s,:]+$/u, '')}`
    : text.slice(edit.length);
  if ((target.match(/\b(?:trang|page)\b/gu) ?? []).length !== 1) return false;
  const activity = leading
    ? ACTIVITY_FIRST_VI.test(target) || ACTIVITY_TARGET_EN.test(target)
    : ACTIVITY_TARGET_VI.test(target) || ACTIVITY_TARGET_EN.test(target);
  return activity && isSupportedModification(instruction, [], admission);
}

// M6 (kế hoạch tìm theo mô tả, G1, G5): "… vào trang về <mô tả>", "Sửa trang
// dùng để <mô tả>: <việc>". The same cues as the AI service's rules, folded.
const DESCRIPTION_CUE_VI =
  '(?:dung de|dung cho|de|noi ve|viet ve|ve|ghi lai|ghi chep|ghi|theo doi|lien quan (?:den|toi)|chuyen ve)';
const DESCRIPTION_CUE_EN =
  '(?:about|for|on|covering|used for|that (?:covers|tracks|is about)|where (?:we|i) (?:track|keep|write down|write))';

/**
 * The sentence is exactly the edit clause and "trang <cue> <mô tả>", in either
 * order. The description names the Page (it may hold "xoá", which is no edit
 * here); the edit clause passes the usual admission.
 */
export function isSupportedDescriptionModification(
  source: string,
  instruction: string,
  description: string,
  admission: ModificationAdmission = {},
): boolean {
  const fold = (text: string) =>
    foldInstruction(text).replace(/\s+/gu, ' ').trim();
  const text = fold(withoutPoliteTail(source));
  const edit = escapeRegExp(fold(withoutPoliteTail(instruction)));
  const named = fold(description);
  if (!edit || !named || /\b(?:trang|page)\b/u.test(named)) return false;
  const what = escapeRegExp(named);
  const shapes = [
    `^${edit} (?:vao|trong|o|tren|tai|cho) trang ${DESCRIPTION_CUE_VI} ${what}$`,
    `^(?:${vocabularyPattern('lead')} )?(?:sua|chinh sua|chinh|cap nhat) trang ${DESCRIPTION_CUE_VI} ${what} ?[:,;] ${edit}$`,
    `^${edit} (?:to|in|on|into) the page ${DESCRIPTION_CUE_EN} ${what}$`,
    `^(?:please )?(?:edit|update) the page ${DESCRIPTION_CUE_EN} ${what} ?[:,;] ${edit}$`,
  ];
  return (
    shapes.some((shape) => new RegExp(shape, 'u').test(text)) &&
    isSupportedModification(instruction, [], admission)
  );
}

/**
 * M8 (kế hoạch ngữ cảnh RAG, I6): the sentence without "… dựa trên <nguồn>".
 * The source names what to read, never an edit; the rest passes the usual
 * admission. Null when the sentence does not end with that source.
 */
export function withoutBasedOn(source: string, basedOn: string): string | null {
  const text = withoutPoliteTail(source).trim();
  const cue = new RegExp(
    `\\s*,?\\s+(?:dựa trên|dựa vào|căn cứ vào|theo nội dung(?:\\s+(?:của|trong))?|tham khảo|based on|according to)\\s+${escapeRegExp(basedOn.normalize('NFC').trim())}$`,
    'iu',
  );
  const match = cue.exec(text);
  return match && match.index > 0 ? text.slice(0, match.index) : null;
}

// M7 (kế hoạch tìm theo nội dung, H1): "… vào trang có nhắc tới <X>", "Tìm
// trang có nói về <X> rồi <việc>". The same cues as the AI service's rules.
const CONTENT_CUE_VI =
  '(?:co noi ve|co nhac toi|co nhac den|co nhac|co ghi(?! chu\\b)|co chua|chua|co noi dung|co doan(?: noi ve)?)';
const CONTENT_CUE_EN =
  '(?:that mentions|that talks about|that contains|mentioning|containing)';

/**
 * The sentence is exactly the edit clause and "trang <cue> <X>", or "tìm
 * trang <cue> <X>" then the edit. The words name the Page, never an edit;
 * the edit clause passes the usual admission.
 */
export function isSupportedContentModification(
  source: string,
  instruction: string,
  topic: string,
  admission: ModificationAdmission = {},
): boolean {
  const fold = (text: string) =>
    foldInstruction(text).replace(/\s+/gu, ' ').trim();
  const text = fold(withoutPoliteTail(source));
  const edit = escapeRegExp(fold(withoutPoliteTail(instruction)));
  const words = fold(topic);
  if (!edit || !words || /\b(?:trang|page)\b/u.test(words)) return false;
  const what = escapeRegExp(words);
  const shapes = [
    `^${edit} (?:vao|trong|o|tren|tai|cho) (?:trang|page) ${CONTENT_CUE_VI} ${what}$`,
    `^(?:${vocabularyPattern('lead')} )?tim (?:(?:mot|1|cai) )?(?:trang|page) (?:nao )?${CONTENT_CUE_VI} ${what}(?: ?[,;:] ?(?:(?:roi|sau do|xong) )?| (?:roi|sau do) )${edit}$`,
    `^${edit} (?:to|in|on|into) the page ${CONTENT_CUE_EN} ${what}$`,
    `^(?:please )?find the page ${CONTENT_CUE_EN} ${what}(?: ?[,;:] ?(?:then )?| (?:and then|then|and) )${edit}$`,
  ];
  return (
    shapes.some((shape) => new RegExp(shape, 'u').test(text)) &&
    isSupportedModification(instruction, [], admission)
  );
}

/**
 * M4 (kế hoạch lọc theo cấu trúc, E4): the sentence without its place
 * ("… trong trang Dự án A", "… thuộc Dự án A", "… in the Marketing
 * teamspace"). The place names an ancestor Page or a teamspace, never an
 * edit. Null when the sentence does not end with that place.
 */
export function withoutPageScope(
  source: string,
  scope: { parentTitle: string | null; teamspaceName: string | null },
): string | null {
  const name = scope.parentTitle ?? scope.teamspaceName;
  if (!name) return null;
  const fold = (text: string) =>
    foldInstruction(text).replace(/\s+/gu, ' ').trim();
  const text = fold(withoutPoliteTail(source));
  const quote = '["\'“”‘’`]?';
  const place = new RegExp(
    ` (?:(?:trong|cua|thuoc) (?:(?:trang|du an|teamspace) )?|(?:in|of|under|inside) (?:the )?(?:(?:project|teamspace) )?)${quote}${escapeRegExp(fold(name))}${quote}(?: (?:page|project|teamspace))?$`,
    'u',
  );
  const match = place.exec(text);
  return match ? text.slice(0, match.index) : null;
}

/** Why a request was refused; it never changes what is refused (kế hoạch sửa nhỏ, D3). */
export type UnsupportedModificationDetail =
  // pageAction: the word acts on a whole Page ("xoá trang", "đổi tên trang").
  // misplaced (kế hoạch câu tự nhiên, N4): a supported verb ("sửa", "xoá") that
  // is not where the sentence's command is; the user gets an example, not quotes.
  | {
      kind: 'BLOCKED_WORD';
      term: string;
      pageAction: boolean;
      misplaced?: boolean;
    }
  | { kind: 'PUNCTUATION'; term: string }
  | { kind: 'MIXED' }

  // "xoá hết / tất cả": only named blocks are deleted (kế hoạch xoá block).
  | { kind: 'BULK' }
  | { kind: 'GENERIC' };

const MAX_TERM_LENGTH = 30;

const PAGE_OBJECT =
  /^(?:(?:ten|toan bo_?|het|ca|noi dung|cua|luon|han|di)\s+)*(?:trang|page)\b/u;

const SUPPORTED_VERB =
  /^(?:them|chen|bo sung|ghi them|add|insert|append|prepend|tich|danh dau|bo tich|bo danh dau|hoan thanh|lam xong|check|uncheck|mark|chinh sua|thay doi|doi|sua|thay|chinh|cap nhat|change|update|edit|replace|xoa|bo|go|delete|remove)\b/u;

// Any supported verb, anywhere (N4: a command before the refused verb).
const ANY_SUPPORTED_VERB = new RegExp(
  `\\b${SUPPORTED_VERB.source.slice(1)}`,
  'u',
);

const SECOND_KIND =
  /\b(?:va|and|roi|then|sau do)\s+(?:them|chen|bo sung|ghi them|add|insert|append|prepend|tich|danh dau|bo tich|hoan thanh|lam xong|check|uncheck|mark|doi|sua|thay|chinh|cap nhat|change|update|edit|replace|xoa|delete|remove|go)\b/u;

/** The user's own words (with their marks) for a folded word sequence. */
function originalWords(
  words: readonly string[],
  folded: readonly string[],
  term: string,
): string {
  const wanted = term.split(' ');
  // Keep the "_" of a folded non-verb ("bộ" is "bo_"): it is part of the word.
  const bare = folded.map((word) =>
    word.replace(/^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_]+$/gu, ''),
  );
  for (let start = 0; start + wanted.length <= bare.length; start++) {
    if (wanted.every((word, offset) => bare[start + offset] === word)) {
      const text = words
        .slice(start, start + wanted.length)
        .join(' ')
        .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      return text.length > MAX_TERM_LENGTH
        ? `${text.slice(0, MAX_TERM_LENGTH - 1)}…`
        : text;
    }
  }
  return term;
}

export function explainUnsupportedModification(
  source: string,
  pageNames: readonly string[] = [],
): UnsupportedModificationDetail {
  const masked = maskQuotedText(dropUnclosedQuotes(source));
  if (masked === null) return { kind: 'GENERIC' };
  const words = masked.split(/\s+/u).filter(Boolean);
  const folded = words.map((word) => foldCommand(word));
  const targeted = maskPageNames(
    stripCommandPrefix(folded.join(' ')),
    pageNames,
  );
  const command = withoutLeadingTarget(
    normalizeCommand(withoutLeadingTarget(targeted)),
  );
  const punctuation = /[;?!\n]/u.exec(command);
  if (punctuation) return { kind: 'PUNCTUATION', term: punctuation[0] };
  const blocked = (
    area: string,
    whole = false,
  ): UnsupportedModificationDetail | null => {
    const verbs = new RegExp(BLOCKED_VERB.source, 'gu');
    for (const match of area.matchAll(verbs)) {
      const after = area.slice(match.index + match[0].length).trim();
      const page = PAGE_OBJECT.exec(after);
      const leading =
        match.index === 0 ||
        /\b(?:va|and|roi|then|sau do)\s+$/u.test(area.slice(0, match.index));

      // A leading "xoá" is a supported delete: only its object is wrong.
      if (DELETE_VERB.test(match[0]) && leading && !page) {
        if (match.index === 0 && BULK.test(after)) return { kind: 'BULK' };
        continue;
      }
      const term = page ? `${match[0]} ${page[0]}` : match[0];
      const before = area.slice(0, match.index);
      // Only a sentence with no command before this verb ("A ở trang X xoá đi");
      // "tích xoá dữ liệu" holds a command inside data and keeps the quote hint.
      const misplaced =
        whole &&
        !page &&
        !leading &&
        SUPPORTED_VERB.test(match[0]) &&
        !SECOND_KIND.test(area) &&
        !ANY_SUPPORTED_VERB.test(before) &&
        !TODO_VERB.test(before.trim());
      return {
        kind: 'BLOCKED_WORD',
        term: originalWords(words, folded, term),
        pageAction: !!page,
        ...(misplaced ? { misplaced: true } : {}),
      };
    }
    return null;
  };

  // "đổi X thành Y": the leading verb is allowed; look inside X and Y only.
  const edit = TEXT_EDIT.exec(command.replace(TARGET_SUFFIX, ''));
  if (edit?.groups?.change) {
    const verb = command
      .slice(0, command.length - command.replace(/^\S+\s+/u, '').length)
      .trim();
    const page = PAGE_OBJECT.exec(edit.groups.change);
    if (page) {
      return {
        kind: 'BLOCKED_WORD',
        term: originalWords(words, folded, `${verb} ${page[0]}`),
        pageAction: true,
      };
    }
    const inChange = blocked(edit.groups.change);
    if (inChange) return inChange;
  } else {
    const anywhere = blocked(command, true);
    if (anywhere) return anywhere;
  }
  if (SUPPORTED_VERB.test(command) && SECOND_KIND.test(command)) {
    return { kind: 'MIXED' };
  }
  return { kind: 'GENERIC' };
}

export function hasSourceBackedCurrentPage(
  instruction: string,
  currentPageId?: string,
): boolean {
  const masked = maskQuotedText(instruction);
  if (masked === null) return false;
  const text = foldInstruction(masked);
  const markers = [...text.matchAll(/\b(?:trang|page)\b/gu)];
  // A named Page is never redirected to the current Page by model output.
  if (markers.length) {
    return (
      markers.length === 1 &&
      /\b(?:(?:trang|page)\s+(?:nay|hien tai|dang mo)|(?:this|current)\s+page)\b/u.test(
        text,
      )
    );
  }
  return !!currentPageId && isSupportedModification(instruction);
}
