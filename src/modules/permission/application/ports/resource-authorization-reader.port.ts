export interface ResourceAuthorizationContext {
  pageId: string;
  workspaceId: string;
  teamspaceId: string | null;
  isLocked: boolean;
}

export interface ResourceAuthorizationReader {
  findPageContext(pageId: string): Promise<ResourceAuthorizationContext | null>;

  findPageBlockContext(
    blockId: string,
  ): Promise<ResourceAuthorizationContext | null>;
}
