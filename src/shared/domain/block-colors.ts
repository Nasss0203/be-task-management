export const BLOCK_COLORS = [
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
] as const;

export const BLOCK_COLOR_PATTERN = `(?:${BLOCK_COLORS.join('|')}|#[0-9a-fA-F]{6})`;
