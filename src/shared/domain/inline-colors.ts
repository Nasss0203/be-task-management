import { BLOCK_COLOR_PATTERN } from './block-colors';

const TOKEN = new RegExp(
  [
    '\\\\[\\\\*~`[\\]()_]',
    '`[^`]+`',
    `\\]\\((?:color|bg):${BLOCK_COLOR_PATTERN}\\)`,
    '[[\\]]',
  ].join('|'),
  'g',
);

export function stripInlineColors(text: string): string {
  const openings: number[] = [];
  const cuts: { at: number; length: number }[] = [];

  for (const { 0: token, index } of text.matchAll(TOKEN)) {
    if (token === '[') openings.push(index);
    if (!token.startsWith(']')) continue;

    const opening = openings.pop();
    if (opening === undefined || token === ']' || opening + 1 === index) {
      continue;
    }
    cuts.push({ at: opening, length: 1 }, { at: index, length: token.length });
  }

  let result = '';
  let last = 0;
  for (const { at, length } of cuts.sort((a, b) => a.at - b.at)) {
    result += text.slice(last, at);
    last = at + length;
  }
  return result + text.slice(last);
}
