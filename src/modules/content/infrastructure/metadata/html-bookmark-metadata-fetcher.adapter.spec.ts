import { BadRequestException } from '@nestjs/common';
import { lookup } from 'dns/promises';
import { HtmlBookmarkMetadataFetcherAdapter } from './html-bookmark-metadata-fetcher.adapter';

jest.mock('dns/promises', () => ({ lookup: jest.fn() }));

const PUBLIC_ADDRESS = '93.184.216.34';
const lookupMock = lookup as unknown as jest.Mock;

const html = (body: string, contentType = 'text/html; charset=utf-8') =>
  new Response(body, { headers: { 'content-type': contentType } });

const redirect = (location?: string) =>
  new Response(null, {
    status: 302,
    headers: location ? { location } : undefined,
  });

describe('HtmlBookmarkMetadataFetcherAdapter', () => {
  const fetcher = new HtmlBookmarkMetadataFetcherAdapter();
  let request: jest.SpyInstance;

  beforeEach(() => {
    lookupMock.mockReset().mockResolvedValue([{ address: PUBLIC_ADDRESS }]);
    request = jest
      .spyOn(global, 'fetch')
      .mockImplementation(() => Promise.resolve(html('<title>Page</title>')));
  });

  afterEach(() => jest.restoreAllMocks());

  const requestedUrls = () =>
    (request.mock.calls as [string][]).map(([url]) => url);

  describe('non-public addresses', () => {
    it.each([
      '0.0.0.0',
      '0.255.255.255',
      '10.0.0.1',
      '100.64.0.1',
      '100.127.255.255',
      '127.0.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.255',
      '192.0.0.1',
      '192.168.1.1',
      '198.18.0.1',
      '198.19.255.255',
      '224.0.0.1',
      '255.255.255.255',
      '::',
      '::1',
      '::ffff:0.0.0.0',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::ffff:169.254.169.254',
      'fc00::1',
      'fdff::1',
      'fe80::1',
      'febf::1',
      'ff02::1',
    ])('blocks a hostname that resolves to %s', async (address) => {
      lookupMock.mockResolvedValue([{ address: PUBLIC_ADDRESS }, { address }]);

      await expect(
        fetcher.fetch('https://example.test'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(request).not.toHaveBeenCalled();
    });

    it.each([
      'http://0.0.0.0:8080',
      'http://0/',
      'http://127.1/',
      'http://2130706433/',
      'http://localhost:8080',
      'http://api.localhost',
    ])('blocks %s without a DNS lookup', async (url) => {
      await expect(fetcher.fetch(url)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(lookupMock).not.toHaveBeenCalled();
      expect(request).not.toHaveBeenCalled();
    });

    it('checks every redirect before following it', async () => {
      request.mockResolvedValueOnce(redirect('http://0.0.0.0:8080/'));

      await expect(
        fetcher.fetch('https://example.test'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(requestedUrls()).toEqual(['https://example.test/']);
    });

    it.each([
      '9.255.255.255',
      '11.0.0.0',
      '100.63.255.255',
      '100.128.0.0',
      '172.15.255.255',
      '172.32.0.0',
      '192.0.1.1',
      '198.17.255.255',
      '198.20.0.0',
      '223.255.255.255',
      '::ffff:8.8.8.8',
      '2606:4700::1111',
    ])('still allows the public address %s', async (address) => {
      lookupMock.mockResolvedValue([{ address }]);

      await expect(
        fetcher.fetch('https://example.test'),
      ).resolves.toMatchObject({ title: 'Page' });
      expect(request).toHaveBeenCalledTimes(1);
    });

    it('allows a public IP address in the URL', async () => {
      await fetcher.fetch(`http://${PUBLIC_ADDRESS}/`);

      expect(requestedUrls()).toEqual([`http://${PUBLIC_ADDRESS}/`]);
    });
  });

  describe('requests', () => {
    it('adds https and follows relative redirects itself', async () => {
      request.mockResolvedValueOnce(redirect('/next'));

      await fetcher.fetch('  example.test/start  ');

      expect(requestedUrls()).toEqual([
        'https://example.test/start',
        'https://example.test/next',
      ]);
      expect(request).toHaveBeenCalledWith(
        'https://example.test/start',
        expect.objectContaining({ redirect: 'manual' }),
      );
      expect(lookupMock).toHaveBeenCalledTimes(2);
    });

    it('stops after three redirects', async () => {
      request.mockImplementation(() => Promise.resolve(redirect('/again')));

      await expect(fetcher.fetch('https://example.test')).rejects.toThrow(
        'Too many redirects',
      );
      expect(request).toHaveBeenCalledTimes(4);
    });

    it.each(['', '   ', 'https://'])('rejects the URL "%s"', async (url) => {
      await expect(fetcher.fetch(url)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(request).not.toHaveBeenCalled();
    });

    it('rejects a hostname that cannot be resolved', async () => {
      lookupMock.mockRejectedValue(new Error('ENOTFOUND'));

      await expect(fetcher.fetch('https://missing.test')).rejects.toThrow(
        'Unable to resolve URL hostname',
      );
      expect(request).not.toHaveBeenCalled();
    });

    it.each([
      ['a redirect without a location', redirect(), 'Invalid redirect'],
      [
        'an error page',
        new Response('', { status: 503 }),
        'Website returned status 503',
      ],
      [
        'a file that is not HTML',
        html('{}', 'application/json'),
        'does not point to an HTML document',
      ],
    ])('rejects %s', async (_name, response, message) => {
      request.mockResolvedValue(response);

      await expect(fetcher.fetch('https://example.test')).rejects.toThrow(
        message,
      );
    });

    it('hides the reason for a network error', async () => {
      request.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.1'));

      await expect(fetcher.fetch('https://example.test')).rejects.toThrow(
        'Unable to fetch bookmark metadata',
      );
    });
  });

  describe('metadata', () => {
    it('prefers Open Graph values and resolves relative images', async () => {
      request.mockResolvedValue(
        html(`
          <title>Plain title</title>
          <meta property="og:title" content=" Open Graph title ">
          <meta name="twitter:title" content="Twitter title">
          <meta property="og:description" content="Description">
          <meta property="og:site_name" content="Example">
          <meta property="og:image" content="/cover.png">
          <link rel="icon" href="favicon.ico">
        `),
      );

      await expect(fetcher.fetch('https://example.test/a/b')).resolves.toEqual({
        url: 'https://example.test/a/b',
        title: 'Open Graph title',
        description: 'Description',
        siteName: 'Example',
        faviconUrl: 'https://example.test/a/favicon.ico',
        imageUrl: 'https://example.test/cover.png',
      });
    });

    it('uses the hostname and empty values when the page has no metadata', async () => {
      request.mockResolvedValue(
        html('<meta property="og:image" content="http://[bad">'),
      );

      await expect(fetcher.fetch('https://example.test')).resolves.toEqual({
        url: 'https://example.test/',
        title: 'example.test',
        description: null,
        siteName: null,
        faviconUrl: null,
        imageUrl: null,
      });
    });
  });
});
