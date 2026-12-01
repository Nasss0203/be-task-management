import { CalendarFeedTokenService } from './calendar-feed-token.service';
import { PageShareLinkTokenService } from './page-share-link-token.service';

const originalSecret = process.env.SHARE_LINK_SECRET;

function createService(
  Service: typeof PageShareLinkTokenService | typeof CalendarFeedTokenService,
  secret = 'unit-test-only',
) {
  process.env.SHARE_LINK_SECRET = secret;
  const service = new Service();
  service.onModuleInit();
  return service;
}

afterEach(() => {
  if (originalSecret === undefined) delete process.env.SHARE_LINK_SECRET;
  else process.env.SHARE_LINK_SECRET = originalSecret;
});

describe.each([
  ['page share link', PageShareLinkTokenService],
  ['calendar feed', CalendarFeedTokenService],
])('%s token', (_name, Service) => {
  it.each(['link-1', 'đường-dẫn/1?x=~~~'])('restores %s', (linkId) => {
    const service = createService(Service);
    const token = service.generate(linkId);

    expect(token).toMatch(/^[\w-]+\.[\w-]+$/);
    expect(service.verify(token)).toEqual({ linkId });
  });

  it('rejects the signature of another link', () => {
    const service = createService(Service);
    const [linkPart] = service.generate('link-1').split('.');
    const [, otherSignature] = service.generate('link-2').split('.');

    expect(service.verify(`${linkPart}.${otherSignature}`)).toBeNull();
  });

  it('rejects a token signed with another secret', () => {
    const token = createService(Service, 'first').generate('link-1');

    expect(createService(Service, 'second').verify(token)).toBeNull();
  });

  it.each(['', 'no-signature', '.signature', 'link.', 'a.b.c', 'a.b'])(
    'rejects malformed token "%s"',
    (token) => {
      expect(createService(Service).verify(token)).toBeNull();
    },
  );

  it('refuses to start without a secret', () => {
    delete process.env.SHARE_LINK_SECRET;

    expect(() => new Service().onModuleInit()).toThrow(
      'SHARE_LINK_SECRET is not set',
    );
  });
});

describe('token separation', () => {
  it('does not accept a page share token as a calendar token or the reverse', () => {
    const page = createService(PageShareLinkTokenService);
    const calendar = createService(CalendarFeedTokenService);

    expect(calendar.verify(page.generate('link-1'))).toBeNull();
    expect(page.verify(calendar.generate('link-1'))).toBeNull();
  });
});
