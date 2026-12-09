import { Global, Module } from '@nestjs/common';
import { PUBLIC_PAGE_ACCESS } from 'src/shared/application/ports/public-page-access.port';

import { PublicPageAccessService } from './application/services/public-page-access.service';
import { ContentModule } from './content.module';

@Global()
@Module({
  imports: [ContentModule],
  providers: [
    { provide: PUBLIC_PAGE_ACCESS, useClass: PublicPageAccessService },
  ],
  exports: [PUBLIC_PAGE_ACCESS],
})
export class PublicPageAccessModule {}
