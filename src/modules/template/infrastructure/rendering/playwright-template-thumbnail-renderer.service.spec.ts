import type { ConfigService } from '@nestjs/config';
import type { Request, Route } from 'playwright';

import { PlaywrightTemplateThumbnailRendererService } from './playwright-template-thumbnail-renderer.service';

type RouteHandler = (route: Route) => Promise<void>;

const routeHandlers: RouteHandler[] = [];
const mockGoto = jest.fn();
const mockWaitFor = jest.fn();
const mockLocator = jest.fn(() => ({ waitFor: mockWaitFor }));
const mockScreenshot = jest.fn();
const mockClose = jest.fn();

jest.mock('playwright', () => ({
  chromium: {
    launch: jest.fn(() =>
      Promise.resolve({
        newPage: jest.fn(() =>
          Promise.resolve({
            route: jest.fn((_url: string, handler: RouteHandler) => {
              routeHandlers.push(handler);
              return Promise.resolve();
            }),
            goto: mockGoto,
            locator: mockLocator,
            evaluate: jest.fn().mockResolvedValue(undefined),
            screenshot: mockScreenshot,
          }),
        ),
        close: mockClose,
      }),
    ),
  },
}));

function fakeRoute(url: string) {
  const request = {
    url: () => url,
    headers: () => ({ accept: '*/*' }),
  } as unknown as Request;
  const continueRoute = jest.fn().mockResolvedValue(undefined);

  return {
    route: {
      request: () => request,
      continue: continueRoute,
    } as unknown as Route,
    continueRoute,
  };
}

describe('PlaywrightTemplateThumbnailRendererService', () => {
  const config = {
    getOrThrow: (key: string) =>
      key === 'TEMPLATE_RENDER_FRONTEND_URL'
        ? 'https://app.taskmanly.test'
        : 'render-secret',
  } as unknown as ConfigService;

  const renderer = new PlaywrightTemplateThumbnailRendererService(config);

  const render = () =>
    renderer.render({ templateId: 'template-1', versionId: 'version-1' });

  beforeEach(() => {
    routeHandlers.length = 0;
    jest.clearAllMocks();
    mockGoto.mockResolvedValue({ ok: () => true, status: () => 200 });
    mockWaitFor.mockResolvedValue(undefined);
    mockScreenshot.mockResolvedValue(Buffer.from('png'));
    mockClose.mockResolvedValue(undefined);
  });

  it('sends the render key to the render page origin', async () => {
    await render();
    const { route, continueRoute } = fakeRoute(
      'https://app.taskmanly.test/internal/template-render/template-1/versions/version-1',
    );

    await routeHandlers[0](route);

    expect(continueRoute).toHaveBeenCalledWith({
      headers: { accept: '*/*', 'x-template-render-key': 'render-secret' },
    });
  });

  it('does not send the render key to other origins', async () => {
    await render();
    const { route, continueRoute } = fakeRoute(
      'https://images.example.com/cover.png',
    );

    await routeHandlers[0](route);

    expect(continueRoute).toHaveBeenCalledWith();
  });

  it('takes the screenshot after the template is marked as rendered', async () => {
    const result = await render();

    expect(mockLocator).toHaveBeenCalledWith('[data-template-render="ready"]');
    expect(mockWaitFor).toHaveBeenCalledWith({
      state: 'attached',
      timeout: 15_000,
    });
    expect(mockWaitFor.mock.invocationCallOrder[0]).toBeLessThan(
      mockScreenshot.mock.invocationCallOrder[0],
    );
    expect(result.buffer).toEqual(Buffer.from('png'));
  });

  it('fails without a screenshot when the page never renders the template', async () => {
    mockWaitFor.mockRejectedValue(new Error('Timeout 15000ms exceeded'));

    await expect(render()).rejects.toThrow(
      'Template render page did not finish rendering the template',
    );
    expect(mockScreenshot).not.toHaveBeenCalled();
    expect(mockClose).toHaveBeenCalled();
  });

  it('fails before waiting when the page responds with an error status', async () => {
    mockGoto.mockResolvedValue({ ok: () => false, status: () => 500 });

    await expect(render()).rejects.toThrow(
      'Template render page failed with status 500',
    );
    expect(mockWaitFor).not.toHaveBeenCalled();
    expect(mockScreenshot).not.toHaveBeenCalled();
  });
});
