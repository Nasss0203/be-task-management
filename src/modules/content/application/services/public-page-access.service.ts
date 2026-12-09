import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PublicPageAccess } from 'src/shared/application/ports/public-page-access.port';
import { PublicationAvailabilityService } from './publication-availability.service';
import { CONTENT_TYPES } from 'src/modules/content/content.types';
import type { PagePublicationRepository } from 'src/modules/content/domain/repositories/page-publication.repository';
import type { PublishedSiteRepository } from 'src/modules/content/domain/repositories/published-site.repository';

@Injectable()
export class PublicPageAccessService implements PublicPageAccess {
  private readonly logger = new Logger(PublicPageAccessService.name);

  constructor(
    @Inject(CONTENT_TYPES.repositories.PagePublicationRepository)
    private readonly publications: PagePublicationRepository,
    @Inject(CONTENT_TYPES.repositories.PublishedSiteRepository)
    private readonly sites: PublishedSiteRepository,
    private readonly availability: PublicationAvailabilityService,
  ) {}

  async isPublic(pageId: string): Promise<boolean> {
    try {
      for (const publication of await this.publications.findByPageId(pageId)) {
        if (publication.getUnpublishedAt() !== null) continue;
        const site = await this.sites.findById(publication.getSiteId());
        if (site && (await this.availability.isAvailable(site, publication))) {
          return true;
        }
      }
    } catch (error) {
      this.logger.debug(
        'Public realtime availability failed: ' +
          (error instanceof Error ? error.message : String(error)),
      );
    }
    return false;
  }
}
