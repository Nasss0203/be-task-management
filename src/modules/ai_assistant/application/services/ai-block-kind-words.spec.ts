import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

import { AI_MODIFICATION_SUPPORTED_BLOCK_TYPES } from '../constants/ai-modification-plan.constant';
import {
  AI_BLOCK_KINDS,
  blockKindWords,
  enabledBlockTypes,
} from './ai-block-kind-words';
import { sameVocabulary } from './ai-vi-vocabulary-words';

const OWN = join(__dirname, 'ai-block-kinds.json');
const AI_SERVICE_COPY = join(
  __dirname,
  '../../../../../../ai-task/app/shared/block_kinds.json',
);

const read = (path: string) =>
  JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;

describe('shared block kind catalog', () => {
  (existsSync(AI_SERVICE_COPY) ? it : it.skip)(
    'is the same file as in the AI service',
    () => {
      expect(sameVocabulary(read(OWN), read(AI_SERVICE_COPY))).toBe(true);
    },
  );

  it('finds one word of difference', () => {
    const own = read(OWN) as { kinds: { words: string[] }[] };
    const changed = {
      ...own,
      kinds: [
        { ...own.kinds[0], words: [...own.kinds[0].words, 'thêm từ'] },
        ...own.kinds.slice(1),
      ],
    };
    expect(sameVocabulary(own, changed)).toBe(false);
  });

  it('lets the AI edit exactly the block types the plan validator supports', () => {
    expect(new Set(enabledBlockTypes())).toEqual(
      new Set(AI_MODIFICATION_SUPPORTED_BLOCK_TYPES),
    );
  });

  it('names a heading or a toggle without quotes, and every kind is insertable', () => {
    expect(blockKindWords((kind) => kind.insert && kind.label)).toEqual([
      'heading',
      'tiêu đề',
      'toggle',
    ]);
    expect(AI_BLOCK_KINDS.every((kind) => kind.insert)).toBe(true);
  });
});
