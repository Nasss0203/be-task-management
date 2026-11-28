import { posix } from 'path';

const INVALID_NAME_CHARS = /[/\\:*?"<>|]|\p{Cc}/gu;
const MAX_NAME_LENGTH = 80;

export function safeName(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(INVALID_NAME_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH)
    .replace(/[. ]+$/, '');
  return cleaned || fallback;
}

export function nameWithId(raw: string, fallback: string, id: string): string {
  return `${safeName(raw, fallback)}-${id.slice(0, 8)}`;
}

export function relativePath(fromFile: string, toFile: string): string {
  return posix.relative(posix.dirname(fromFile), toFile);
}

export type LayoutPage = {
  id: string;
  title: string;
  parentPageId: string | null;
};

export function buildPagePaths(pages: LayoutPage[]): Map<string, string> {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const folders = new Map<string, string>();

  const folderOf = (page: LayoutPage, seen: Set<string>): string => {
    const cached = folders.get(page.id);
    if (cached) return cached;

    const parent = page.parentPageId ? byId.get(page.parentPageId) : undefined;
    const base =
      parent && !seen.has(parent.id)
        ? folderOf(parent, seen.add(page.id))
        : 'pages';
    const folder = `${base}/${nameWithId(page.title, 'Untitled', page.id)}`;
    folders.set(page.id, folder);
    return folder;
  };

  return new Map(
    pages.map((page) => [page.id, `${folderOf(page, new Set())}.md`]),
  );
}

export function databasePath(name: string, id: string): string {
  return `databases/${nameWithId(name, 'Untitled database', id)}.csv`;
}

export function attachmentPath(fileName: string, id: string): string {
  return `files/${id}-${safeName(fileName, 'file')}`;
}
