import { PublicPageRealtimeAccess } from './public-page-realtime-access';

function setup() {
  const publications = { findByPageId: jest.fn() };
  const sites = { findById: jest.fn() };
  const availability = { isAvailable: jest.fn() };
  const access = new PublicPageRealtimeAccess(
    publications as never,
    sites as never,
    availability as never,
  );
  return { publications, sites, availability, access };
}

const publication = (unpublishedAt: Date | null) => ({
  getUnpublishedAt: () => unpublishedAt,
  getSiteId: () => 'site',
});

describe('PublicPageRealtimeAccess', () => {
  it('rejects missing and unpublished publications without reading sites', async () => {
    const { access, publications, sites } = setup();
    publications.findByPageId
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([publication(new Date())]);
    await expect(access.isPublic('page')).resolves.toBe(false);
    await expect(access.isPublic('page')).resolves.toBe(false);
    expect(sites.findById).not.toHaveBeenCalled();
  });

  it('uses the existing availability policy for site state and hierarchy', async () => {
    const { access, publications, sites, availability } = setup();
    const candidate = publication(null);
    const site = {};
    publications.findByPageId.mockResolvedValue([candidate]);
    sites.findById.mockResolvedValue(site);
    availability.isAvailable
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await expect(access.isPublic('page')).resolves.toBe(false);
    await expect(access.isPublic('page')).resolves.toBe(true);
    expect(availability.isAvailable).toHaveBeenCalledWith(site, candidate);
  });

  it('fails closed when publication lookup fails', async () => {
    const { access, publications } = setup();
    publications.findByPageId.mockRejectedValue(new Error('unavailable'));
    await expect(access.isPublic('page')).resolves.toBe(false);
  });
});
