import { INestApplication, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MARKETPLACE_TYPES } from 'src/modules/marketplace/marketplace.types';
import { TemplateController } from 'src/modules/template/presentation/http/controllers/template.controller';
import { TEMPLATE_TYPES } from 'src/modules/template/template.types';
import request from 'supertest';
import { PublicTemplateController } from './public-template.controller';

const TEMPLATE_ID = '11111111-1111-4111-8111-111111111111';
const VERSION_ID = '22222222-2222-4222-8222-222222222222';
const SLUG = 'knowledge-base';

const PREVIEW = MARKETPLACE_TYPES.applications.GetPublicTemplatePreviewHandler;
const DETAIL = MARKETPLACE_TYPES.applications.GetPublicTemplateDetailHandler;
const VIEW = MARKETPLACE_TYPES.applications.RecordTemplateViewHandler;
const THUMBNAIL =
  TEMPLATE_TYPES.applications.GetTemplateVersionThumbnailHandler;

describe('Public template routes (HTTP)', () => {
  let app: INestApplication;

  const handlers = new Map(
    [
      ...Object.values(MARKETPLACE_TYPES.applications),
      ...Object.values(TEMPLATE_TYPES.applications),
    ].map((token) => [
      token,
      { execute: jest.fn<Promise<unknown>, [unknown]>() },
    ]),
  );
  const executeOf = (token: symbol) => handlers.get(token)!.execute;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PublicTemplateController, TemplateController],
      providers: [...handlers].map(([provide, useValue]) => ({
        provide,
        useValue,
      })),
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    handlers.forEach(({ execute }) => execute.mockReset());
  });

  it.each([
    ['detail', 'get', `/public/templates/${SLUG}`, DETAIL],
    [
      'preview with a bad template id',
      'get',
      `/public/templates/${SLUG}/versions/${VERSION_ID}/preview`,
      PREVIEW,
    ],
    [
      'preview with a bad version id',
      'get',
      `/public/templates/${TEMPLATE_ID}/versions/v1/preview`,
      PREVIEW,
    ],
    ['view', 'post', `/public/templates/${SLUG}/views`, VIEW],
    [
      'thumbnail with a bad template id',
      'get',
      `/templates/${SLUG}/versions/${VERSION_ID}/thumbnail`,
      THUMBNAIL,
    ],
    [
      'thumbnail with a bad version id',
      'get',
      `/templates/${TEMPLATE_ID}/versions/v1/thumbnail`,
      THUMBNAIL,
    ],
  ] as const)(
    'rejects %s before the handler runs',
    async (_name, method, url, token) => {
      await request(app.getHttpServer())[method](url).expect(400);

      expect(executeOf(token)).not.toHaveBeenCalled();
    },
  );

  const validRoutes = [
    [
      'detail',
      'get',
      `/public/templates/${TEMPLATE_ID}`,
      DETAIL,
      200,
      { templateId: TEMPLATE_ID },
    ],
    [
      'preview',
      'get',
      `/public/templates/${TEMPLATE_ID}/versions/${VERSION_ID}/preview`,
      PREVIEW,
      200,
      { templateId: TEMPLATE_ID, versionId: VERSION_ID },
    ],
    [
      'view',
      'post',
      `/public/templates/${TEMPLATE_ID}/views`,
      VIEW,
      201,
      { templateId: TEMPLATE_ID },
    ],
    [
      'thumbnail',
      'get',
      `/templates/${TEMPLATE_ID}/versions/${VERSION_ID}/thumbnail`,
      THUMBNAIL,
      200,
      { templateId: TEMPLATE_ID, versionId: VERSION_ID },
    ],
  ] as const;

  it.each(validRoutes)(
    'passes valid ids of %s to the handler',
    async (_name, method, url, token, status, ids) => {
      executeOf(token).mockResolvedValue({});

      await request(app.getHttpServer())[method](url).expect(status);

      expect(executeOf(token)).toHaveBeenCalledTimes(1);
      expect(executeOf(token)).toHaveBeenCalledWith(
        expect.objectContaining(ids),
      );
    },
  );

  it.each(validRoutes)(
    'keeps 404 for an unknown UUID on %s',
    async (_name, method, url, token) => {
      executeOf(token).mockRejectedValue(new NotFoundException());

      await request(app.getHttpServer())[method](url).expect(404);
    },
  );
});
