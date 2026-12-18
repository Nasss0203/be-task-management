import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Auth } from 'src/common/decorator/auth.decorator';
import {
  ReadRateLimit,
  StrictWriteRateLimit,
  UploadRateLimit,
  WriteRateLimit,
} from 'src/common/decorator/rate-limit.decorator';
import { RequirePermissions } from 'src/common/decorator/require-permissions.decorator';
import { ResponseMessage } from 'src/common/decorator/response-message.decorator';
import { WorkspaceContext } from 'src/common/decorator/workspace-context.decorator';
import { CreatePageCommand } from 'src/modules/content/application/commands/page/create-page/create-page.command';
import { CreatePageHandler } from 'src/modules/content/application/commands/page/create-page/create-page.handler';
import { DeletePageCommand } from 'src/modules/content/application/commands/page/delete-page/delete-page.command';
import { DeletePageHandler } from 'src/modules/content/application/commands/page/delete-page/delete-page.handler';
import { DuplicatePageCommand } from 'src/modules/content/application/commands/page/duplicate-page/duplicate-page.command';
import { DuplicatePageHandler } from 'src/modules/content/application/commands/page/duplicate-page/duplicate-page.handler';
import { MovePageCommand } from 'src/modules/content/application/commands/page/move-page/move-page.command';
import { MovePageHandler } from 'src/modules/content/application/commands/page/move-page/move-page.handler';
import { PermanentlyDeletePageCommand } from 'src/modules/content/application/commands/page/permanently-delete-page/permanently-delete-page.command';
import { PermanentlyDeletePageHandler } from 'src/modules/content/application/commands/page/permanently-delete-page/permanently-delete-page.handler';
import { RestorePageCommand } from 'src/modules/content/application/commands/page/restore-page/restore-page.command';
import { RestorePageHandler } from 'src/modules/content/application/commands/page/restore-page/restore-page.handler';
import { UpdatePageCommand } from 'src/modules/content/application/commands/page/update-page/update-page.command';
import { UpdatePageHandler } from 'src/modules/content/application/commands/page/update-page/update-page.handler';
import { SetPageLockCommand } from 'src/modules/content/application/commands/page/set-page-lock/set-page-lock.command';
import { SetPageLockHandler } from 'src/modules/content/application/commands/page/set-page-lock/set-page-lock.handler';
import { SetPageLockDto } from 'src/modules/content/application/dto/page/set-page-lock.dto';
import { ApplyPagePresetCommand } from 'src/modules/content/application/commands/page/apply-page-preset/apply-page-preset.command';
import { ApplyPagePresetHandler } from 'src/modules/content/application/commands/page/apply-page-preset/apply-page-preset.handler';
import { ApplyPagePresetDto } from 'src/modules/content/application/dto/page/apply-page-preset.dto';
import { ImportMarkdownPageCommand } from 'src/modules/content/application/commands/page/import-markdown-page/import-markdown-page.command';
import { ImportMarkdownPageHandler } from 'src/modules/content/application/commands/page/import-markdown-page/import-markdown-page.handler';
import { MARKDOWN_IMPORT_LIMITS } from 'src/modules/content/application/commands/page/import-markdown-page/markdown-to-page-blocks';
import { ImportCsvPageCommand } from 'src/modules/content/application/commands/page/import-csv-page/import-csv-page.command';
import { ImportCsvPageHandler } from 'src/modules/content/application/commands/page/import-csv-page/import-csv-page.handler';
import { ImportCsvPageDto } from 'src/modules/content/application/dto/page/import-csv-page.dto';
import { CSV_IMPORT_LIMITS } from 'src/modules/database/application/commands/import-database-rows/read-csv-records';
import { IMPORT_FILE_NAME } from 'src/modules/database/application/commands/import-database-rows/read-import-records';
import { parseMapping } from 'src/modules/database/presentation/http/requests/import-database-rows.request';
import { ListPagePresetsHandler } from 'src/modules/content/application/queries/page/list-page-presets/list-page-presets.handler';
import { CreatePageDto } from 'src/modules/content/application/dto/page/create-page.dto';
import { MovePageDto } from 'src/modules/content/application/dto/page/move-page.dto';
import { PageResponseDto } from 'src/modules/content/application/dto/page/response/page.response.dto';
import { UpdatePageDto } from 'src/modules/content/application/dto/page/update-page.dto';
import { GetPageAccessHandler } from 'src/modules/content/application/queries/page-access/get-page-access/get-page-access.handler';
import { GetPageAccessQuery } from 'src/modules/content/application/queries/page-access/get-page-access/get-page-access.query';
import { FindDeletedPagesHandler } from 'src/modules/content/application/queries/page/find-deleted-pages/find-deleted-pages.handler';
import { FindDeletedPagesQuery } from 'src/modules/content/application/queries/page/find-deleted-pages/find-deleted-pages.query';
import { FindPageByIdHandler } from 'src/modules/content/application/queries/page/find-page-by-id/find-page-by-id.handler';
import { FindPageByIdQuery } from 'src/modules/content/application/queries/page/find-page-by-id/find-page-by-id.query';
import { FindPageByWorkspaceHandler } from 'src/modules/content/application/queries/page/find-page-by-workspace/find-page-by-workspace.handler';
import { FindPageByWorkspaceQuery } from 'src/modules/content/application/queries/page/find-page-by-workspace/find-page-by-workspace.query';
import { FindDatabasesByWorkspaceHandler } from 'src/modules/content/application/queries/page-database/find-databases-by-workspace/find-databases-by-workspace.handler';
import { FindDatabasesByWorkspaceQuery } from 'src/modules/content/application/queries/page-database/find-databases-by-workspace/find-databases-by-workspace.query';
import { PermanentlyDeletePageDatabaseCommand } from 'src/modules/content/application/commands/page-database/permanently-delete-page-database/permanently-delete-page-database.command';
import { PermanentlyDeletePageDatabaseHandler } from 'src/modules/content/application/commands/page-database/permanently-delete-page-database/permanently-delete-page-database.handler';
import { RestorePageDatabaseCommand } from 'src/modules/content/application/commands/page-database/restore-page-database/restore-page-database.command';
import { RestorePageDatabaseHandler } from 'src/modules/content/application/commands/page-database/restore-page-database/restore-page-database.handler';
import { SearchPagesHandler } from 'src/modules/content/application/queries/page/search-pages/search-pages.handler';
import { parsePageSearchFilters } from 'src/modules/content/application/queries/page/search-pages/page-search-filters';
import { SearchPagesQuery } from 'src/modules/content/application/queries/page/search-pages/search-pages.query';
import {
  ListPageMentionTitlesHandler,
  PageMentionTitlesDto,
} from 'src/modules/content/application/queries/page/list-page-mention-titles/list-page-mention-titles.handler';
import {
  type DatabaseMentionTitlesDto,
  ListDatabaseMentionTitlesHandler,
} from 'src/modules/content/application/queries/page-database/list-database-mention-titles/list-database-mention-titles.handler';
import { ListDatabaseMentionTitlesQuery } from 'src/modules/content/application/queries/page-database/list-database-mention-titles/list-database-mention-titles.query';
import { ListPageMentionTitlesQuery } from 'src/modules/content/application/queries/page/list-page-mention-titles/list-page-mention-titles.query';
import { CONTENT_TYPES } from 'src/modules/content/content.types';
import { PERMISSIONS } from 'src/modules/permission/constants/permission.constant';
import { type IAuth } from 'src/types/auth';

@Controller('page')
@ReadRateLimit()
export class PageController {
  constructor(
    @Inject(CONTENT_TYPES.applications.CreatePageHandler)
    private readonly createPageHandler: CreatePageHandler,

    @Inject(CONTENT_TYPES.applications.FindPageByWorkspaceHandler)
    private readonly findPageByWorkspaceHandler: FindPageByWorkspaceHandler,

    @Inject(CONTENT_TYPES.applications.SearchPagesHandler)
    private readonly searchPagesHandler: SearchPagesHandler,

    @Inject(CONTENT_TYPES.applications.ListPageMentionTitlesHandler)
    private readonly listPageMentionTitlesHandler: ListPageMentionTitlesHandler,

    @Inject(CONTENT_TYPES.applications.ListDatabaseMentionTitlesHandler)
    private readonly listDatabaseMentionTitlesHandler: ListDatabaseMentionTitlesHandler,

    @Inject(CONTENT_TYPES.applications.FindDatabasesByWorkspaceHandler)
    private readonly findDatabasesByWorkspaceHandler: FindDatabasesByWorkspaceHandler,

    @Inject(CONTENT_TYPES.applications.RestorePageDatabaseHandler)
    private readonly restorePageDatabaseHandler: RestorePageDatabaseHandler,

    @Inject(CONTENT_TYPES.applications.PermanentlyDeletePageDatabaseHandler)
    private readonly permanentlyDeletePageDatabaseHandler: PermanentlyDeletePageDatabaseHandler,

    @Inject(CONTENT_TYPES.applications.FindDeletedPagesHandler)
    private readonly findDeletedPagesHandler: FindDeletedPagesHandler,

    @Inject(CONTENT_TYPES.applications.FindPageByIdHandler)
    private readonly findPageByIdHandler: FindPageByIdHandler,

    @Inject(CONTENT_TYPES.applications.DeletePageHandler)
    private readonly deletePageHandler: DeletePageHandler,

    @Inject(CONTENT_TYPES.applications.RestorePageHandler)
    private readonly restorePageHandler: RestorePageHandler,

    @Inject(CONTENT_TYPES.applications.PermanentlyDeletePageHandler)
    private readonly permanentlyDeletePageHandler: PermanentlyDeletePageHandler,

    @Inject(CONTENT_TYPES.applications.UpdatePageHandler)
    private readonly updatePageHandler: UpdatePageHandler,

    @Inject(CONTENT_TYPES.applications.SetPageLockHandler)
    private readonly setPageLockHandler: SetPageLockHandler,

    @Inject(CONTENT_TYPES.applications.ApplyPagePresetHandler)
    private readonly applyPagePresetHandler: ApplyPagePresetHandler,

    @Inject(CONTENT_TYPES.applications.ImportMarkdownPageHandler)
    private readonly importMarkdownPageHandler: ImportMarkdownPageHandler,

    @Inject(CONTENT_TYPES.applications.ImportCsvPageHandler)
    private readonly importCsvPageHandler: ImportCsvPageHandler,

    @Inject(CONTENT_TYPES.applications.ListPagePresetsHandler)
    private readonly listPagePresetsHandler: ListPagePresetsHandler,

    @Inject(CONTENT_TYPES.applications.MovePageHandler)
    private readonly movePageHandler: MovePageHandler,

    @Inject(CONTENT_TYPES.applications.DuplicatePageHandler)
    private readonly duplicatePageHandler: DuplicatePageHandler,

    @Inject(CONTENT_TYPES.applications.GetPageAccessHandler)
    private readonly getPageAccessHandler: GetPageAccessHandler,
  ) {}

  @Post()
  @WriteRateLimit()
  @ResponseMessage('Create page')
  create(@Body() createPageDto: CreatePageDto, @Auth() auth: IAuth) {
    return this.createPageHandler.execute(
      new CreatePageCommand(
        auth.id,
        createPageDto.workspace_id,
        createPageDto.title,
        createPageDto.teamspace_id ?? null,
        createPageDto.parent_page_id ?? null,
        createPageDto.icon,
        createPageDto.cover_url,
      ),
    );
  }
  @Get('presets')
  @ResponseMessage('Find page presets')
  findPresets() {
    return this.listPagePresetsHandler.execute();
  }

  @Get('trash')
  @WorkspaceContext({ source: 'query', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.PAGE_READ)
  async findDeletedPages(
    @Query('workspaceId') workspaceId: string,
    @Auth() auth: IAuth,
  ) {
    if (!workspaceId) {
      throw new BadRequestException('workspaceId is required');
    }

    if (!auth?.id) {
      throw new UnauthorizedException('User not authenticated');
    }

    return this.findDeletedPagesHandler.execute(
      new FindDeletedPagesQuery(workspaceId, auth.id),
    );
  }
  @Delete('trash/:pageId')
  @StrictWriteRateLimit()
  @WorkspaceContext({
    source: 'query',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.PAGE_PERMANENT_DELETE)
  async permanentlyDeletePage(
    @Param('pageId') pageId: string,
    @Query('workspaceId')
    workspaceId: string,
    @Auth() auth: IAuth,
  ) {
    if (!workspaceId) {
      throw new BadRequestException('workspaceId is required');
    }

    await this.permanentlyDeletePageHandler.execute(
      new PermanentlyDeletePageCommand(workspaceId, pageId, auth.id),
    );

    return {
      success: true,
    };
  }
  c;

  @ResponseMessage('Find page by workspace')
  @Get('workspace/:workspaceId')
  @WorkspaceContext({ source: 'param', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.PAGE_READ)
  async findAll(
    @Param('workspaceId') workspaceId: string,
    @Auth() auth: IAuth,
  ) {
    return this.findPageByWorkspaceHandler.execute(
      new FindPageByWorkspaceQuery(workspaceId, auth.id),
    );
  }

  @ResponseMessage('Search pages in workspace')
  @Get('workspace/:workspaceId/search')
  @WorkspaceContext({ source: 'param', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.PAGE_READ)
  async search(
    @Param('workspaceId') workspaceId: string,
    @Query('q') q: string | undefined,
    @Query('createdBy') createdBy: unknown,
    @Query('teamspaceId') teamspaceId: unknown,
    @Query('editedWithin') editedWithin: unknown,
    @Auth() auth: IAuth,
  ) {
    return this.searchPagesHandler.execute(
      new SearchPagesQuery(
        workspaceId,
        auth.id,
        typeof q === 'string' ? q : '',
        parsePageSearchFilters({ createdBy, teamspaceId, editedWithin }),
      ),
    );
  }

  @ResponseMessage('List mentioned page titles')
  @Get('workspace/:workspaceId/mention-titles')
  @WorkspaceContext({ source: 'param', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.PAGE_READ)
  async listMentionTitles(
    @Param('workspaceId') workspaceId: string,
    @Query('ids') ids: string | undefined,
    @Auth() auth: IAuth,
  ): Promise<PageMentionTitlesDto> {
    return this.listPageMentionTitlesHandler.execute(
      new ListPageMentionTitlesQuery(
        workspaceId,
        auth.id,
        typeof ids === 'string' && ids ? ids.split(',') : [],
      ),
    );
  }

  @ResponseMessage('List mentioned database names')
  @Get('workspace/:workspaceId/database-mention-titles')
  @WorkspaceContext({ source: 'param', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.PAGE_READ)
  async listDatabaseMentionTitles(
    @Param('workspaceId') workspaceId: string,
    @Query('ids') ids: string | undefined,
    @Auth() auth: IAuth,
  ): Promise<DatabaseMentionTitlesDto> {
    return this.listDatabaseMentionTitlesHandler.execute(
      new ListDatabaseMentionTitlesQuery(
        workspaceId,
        auth.id,
        typeof ids === 'string' && ids ? ids.split(',') : [],
      ),
    );
  }

  @ResponseMessage('Find databases by workspace')
  @Get('workspace/:workspaceId/databases')
  @WorkspaceContext({ source: 'param', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.PAGE_READ)
  async findDatabases(
    @Param('workspaceId') workspaceId: string,
    @Auth() auth: IAuth,
  ) {
    return this.findDatabasesByWorkspaceHandler.execute(
      new FindDatabasesByWorkspaceQuery(workspaceId, auth.id, false),
    );
  }

  @ResponseMessage('Find deleted databases by workspace')
  @Get('workspace/:workspaceId/databases/trash')
  @WorkspaceContext({ source: 'param', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.PAGE_READ)
  async findDeletedDatabases(
    @Param('workspaceId') workspaceId: string,
    @Auth() auth: IAuth,
  ) {
    return this.findDatabasesByWorkspaceHandler.execute(
      new FindDatabasesByWorkspaceQuery(workspaceId, auth.id, true),
    );
  }

  @Patch(':pageId/databases/:databaseId/restore')
  @StrictWriteRateLimit()
  @WorkspaceContext({ source: 'resource', type: 'page', key: 'pageId' })
  @RequirePermissions(PERMISSIONS.PAGE_BLOCK_DELETE)
  @ResponseMessage('Restore database')
  async restoreDatabase(
    @Param('pageId', ParseUUIDPipe) pageId: string,
    @Param('databaseId', ParseUUIDPipe) databaseId: string,
  ) {
    await this.restorePageDatabaseHandler.execute(
      new RestorePageDatabaseCommand(pageId, databaseId),
    );

    return { success: true };
  }

  @Delete(':pageId/databases/:databaseId')
  @StrictWriteRateLimit()
  @WorkspaceContext({ source: 'resource', type: 'page', key: 'pageId' })
  @RequirePermissions(PERMISSIONS.PAGE_BLOCK_DELETE)
  @ResponseMessage('Permanently delete database')
  async permanentlyDeleteDatabase(
    @Param('pageId', ParseUUIDPipe) pageId: string,
    @Param('databaseId', ParseUUIDPipe) databaseId: string,
    @Auth() auth: IAuth,
  ) {
    await this.permanentlyDeletePageDatabaseHandler.execute(
      new PermanentlyDeletePageDatabaseCommand(pageId, databaseId, auth.id),
    );

    return { success: true };
  }

  @Get(':pageId')
  async findOne(
    @Param('pageId') pageId: string,
    @Headers('x-page-share-token') shareToken: string | undefined,
    @Auth() auth: IAuth,
  ) {
    return this.findPageByIdHandler.execute(
      new FindPageByIdQuery(auth.id, pageId, shareToken),
    );
  }

  @Patch(':pageId')
  @WriteRateLimit()
  @WorkspaceContext({ source: 'resource', type: 'page', key: 'pageId' })
  @RequirePermissions(PERMISSIONS.PAGE_UPDATE)
  @ResponseMessage('Update page')
  updatePage(
    @Param('pageId') pageId: string,
    @Body() dto: UpdatePageDto,
    @Auth() auth: IAuth,
  ) {
    return this.updatePageHandler.execute(
      new UpdatePageCommand(pageId, dto, auth.id),
    );
  }

  @Patch(':pageId/lock')
  @WriteRateLimit()
  @WorkspaceContext({ source: 'resource', type: 'page', key: 'pageId' })
  @RequirePermissions(PERMISSIONS.PAGE_LOCK)
  @ResponseMessage('Set page lock')
  setPageLock(
    @Param('pageId', ParseUUIDPipe) pageId: string,
    @Body() dto: SetPageLockDto,
    @Auth() auth: IAuth,
  ) {
    return this.setPageLockHandler.execute(
      new SetPageLockCommand(pageId, dto.locked, auth.id),
    );
  }

  @Put(':pageId/preset')
  @StrictWriteRateLimit()
  @WorkspaceContext({ source: 'resource', type: 'page', key: 'pageId' })
  @RequirePermissions(
    PERMISSIONS.PAGE_BLOCK_CREATE,
    PERMISSIONS.PAGE_BLOCK_DELETE,
  )
  @ResponseMessage('Apply page preset')
  async applyPreset(
    @Param('pageId', ParseUUIDPipe) pageId: string,
    @Body() dto: ApplyPagePresetDto,
    @Auth() auth: IAuth,
  ) {
    await this.applyPagePresetHandler.execute(
      new ApplyPagePresetCommand(pageId, dto.preset, auth.id),
    );
    return { success: true };
  }

  @Post(':pageId/import-csv')
  @UploadRateLimit()
  @WorkspaceContext({ source: 'resource', type: 'page', key: 'pageId' })
  @RequirePermissions(PERMISSIONS.PAGE_BLOCK_CREATE)
  @ResponseMessage('Import CSV as a database')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: CSV_IMPORT_LIMITS.maxFileSize, files: 1 },
    }),
  )
  importCsv(
    @Param('pageId', ParseUUIDPipe) pageId: string,
    @Body() dto: ImportCsvPageDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Auth() auth: IAuth,
  ) {
    if (!file || !IMPORT_FILE_NAME.test(file.originalname)) {
      throw new BadRequestException('Upload a .csv or .xlsx file');
    }

    return this.importCsvPageHandler.execute(
      new ImportCsvPageCommand(
        pageId,
        auth.id,
        dto.target,
        file.originalname,
        file.buffer,
        parseMapping(dto.mapping),
        dto.timeZone ?? null,
        dto.dryRun !== 'false',
      ),
    );
  }

  @Post(':pageId/import-markdown')
  @UploadRateLimit()
  @ResponseMessage('Import Markdown page')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MARKDOWN_IMPORT_LIMITS.maxFileSize, files: 1 },
    }),
  )
  importMarkdown(
    @Param('pageId', ParseUUIDPipe) pageId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Auth() auth: IAuth,
  ) {
    if (
      !file ||
      !/\.(md|markdown)$/i.test(file.originalname) ||
      !/^(text\/markdown|text\/x-markdown|text\/plain|application\/octet-stream)$/i.test(
        file.mimetype,
      )
    ) {
      throw new BadRequestException('Upload a .md file');
    }

    return this.importMarkdownPageHandler.execute(
      new ImportMarkdownPageCommand(
        pageId,
        auth.id,
        file.originalname,
        file.buffer,
      ),
    );
  }

  @Delete(':pageId')
  @StrictWriteRateLimit()
  @WorkspaceContext({ source: 'resource', type: 'page', key: 'pageId' })
  @RequirePermissions(PERMISSIONS.PAGE_DELETE)
  async deletePage(
    @Param('pageId') pageId: string,
    @Query('workspaceId') workspaceId: string,
    @Auth() auth: IAuth,
  ) {
    if (!workspaceId) {
      throw new BadRequestException('workspaceId is required');
    }
    await this.deletePageHandler.execute(
      new DeletePageCommand(workspaceId, pageId, auth.id),
    );
    return { success: true };
  }

  @Patch(':pageId/restore')
  @StrictWriteRateLimit()
  @WorkspaceContext({ source: 'query', key: 'workspaceId' })
  @RequirePermissions(PERMISSIONS.PAGE_DELETE)
  async restorePage(
    @Param('pageId') pageId: string,
    @Query('workspaceId') workspaceId: string,
    @Auth() auth: IAuth,
  ) {
    if (!workspaceId) {
      throw new BadRequestException('workspaceId is required');
    }
    await this.restorePageHandler.execute(
      new RestorePageCommand(workspaceId, pageId, auth.id),
    );
    return { success: true };
  }

  @Patch(':pageId/move')
  @StrictWriteRateLimit()
  @WorkspaceContext({
    source: 'query',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.PAGE_UPDATE)
  async movePage(
    @Param('pageId') pageId: string,
    @Query('workspaceId') workspaceId: string,
    @Body() dto: MovePageDto,
    @Auth() user: IAuth,
  ) {
    if (!workspaceId) {
      throw new BadRequestException('workspaceId is required');
    }

    await this.movePageHandler.execute(
      new MovePageCommand(
        user.id,
        workspaceId,
        pageId,
        dto.parent_page_id ?? null,
        dto.teamspace_id ?? null,
      ),
    );

    return {
      success: true,
    };
  }

  @Post(':pageId/duplicate')
  @StrictWriteRateLimit()
  @WorkspaceContext({
    source: 'query',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.PAGE_CREATE)
  async duplicatePage(
    @Param('pageId') pageId: string,
    @Query('workspaceId') workspaceId: string,
    @Auth() user: IAuth,
  ): Promise<PageResponseDto> {
    if (!workspaceId) {
      throw new BadRequestException('workspaceId is required');
    }

    return this.duplicatePageHandler.execute(
      new DuplicatePageCommand(user.id, workspaceId, pageId),
    );
  }

  @Get(':pageId/access')
  async getPageAccess(@Param('pageId') pageId: string, @Auth() auth: IAuth) {
    return this.getPageAccessHandler.execute(
      new GetPageAccessQuery(auth.id, pageId),
    );
  }
}
