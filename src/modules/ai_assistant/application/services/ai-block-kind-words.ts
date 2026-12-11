import catalog from './ai-block-kinds.json';

export type AiBlockKind = (typeof catalog.kinds)[number];

export const AI_BLOCK_KINDS: readonly AiBlockKind[] = catalog.kinds;

export function blockKindWords(
  include: (kind: AiBlockKind) => boolean,
): string[] {
  return AI_BLOCK_KINDS.filter(include).flatMap((kind) => kind.words);
}

export function enabledBlockTypes(): string[] {
  return [
    ...new Set(
      AI_BLOCK_KINDS.filter((kind) => kind.enabled).map((kind) => kind.type),
    ),
  ];
}
