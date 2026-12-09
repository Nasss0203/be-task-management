export const PUBLIC_PAGE_ACCESS = Symbol('PUBLIC_PAGE_ACCESS');

export interface PublicPageAccess {
  isPublic(pageId: string): Promise<boolean>;
}
