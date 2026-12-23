import { DataSource } from 'typeorm';

import { PageBlockOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-block.orm-entity';
import { PageShareLinkOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page-share-link.orm-entity';
import { PageOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page.orm-entity';
import { TeamspaceMemberOrmEntity } from 'src/modules/teamspace/infrastructure/persistence/typeorm/entities/teamspace-member.orm-entity';
import { TeamspaceOrmEntity } from 'src/modules/teamspace/infrastructure/persistence/typeorm/entities/teamspace.orm-entity';
import { WorkspaceMemberOrmEntity } from 'src/modules/workspace/infrastructure/persistence/typeorm/entities/workspace-member.orm-entity';
import type { PageShareLinkTokenService } from 'src/shared/security/page-share-link-token.service';
import { AuthorizationService } from './application/services/authorization.service';
import { TypeOrmResourceAuthorizationReader } from './infrastructure/persistence/typeorm/adapters/resource-authorization-reader.adapter';
import { TypeOrmTeamspacePermissionReader } from './infrastructure/persistence/typeorm/adapters/teamspace-permission-reader.adapter';
import { TypeOrmWorkspacePermissionReader } from './infrastructure/persistence/typeorm/adapters/workspace-permission-reader.adapter';
import { TypeOrmPageGeneralAccessReader } from './infrastructure/persistence/typeorm/readers/typeorm-page-general-access.reader';
import { TypeOrmPageShareLinkAuthorizationReader } from './infrastructure/persistence/typeorm/readers/typeorm-page-share-link-authorization.reader';
import { TypeOrmPageSharePermissionReader } from './infrastructure/persistence/typeorm/readers/typeorm-page-share-permission.reader';

export function createAuthorizationService(
  db: DataSource,
  shareTokens: Pick<PageShareLinkTokenService, 'verify'> = {
    verify: () => null,
  },
): AuthorizationService {
  const generalAccess = new TypeOrmPageGeneralAccessReader(db);

  return new AuthorizationService(
    new TypeOrmWorkspacePermissionReader(
      db.getRepository(WorkspaceMemberOrmEntity),
    ),
    new TypeOrmTeamspacePermissionReader(
      db.getRepository(TeamspaceOrmEntity),
      db.getRepository(TeamspaceMemberOrmEntity),
    ),
    new TypeOrmResourceAuthorizationReader(
      db.getRepository(PageOrmEntity),
      db.getRepository(PageBlockOrmEntity),
    ),
    new TypeOrmPageSharePermissionReader(db),
    generalAccess,
    new TypeOrmPageShareLinkAuthorizationReader(
      db.getRepository(PageShareLinkOrmEntity),
      generalAccess,
      shareTokens as PageShareLinkTokenService,
    ),
  );
}
