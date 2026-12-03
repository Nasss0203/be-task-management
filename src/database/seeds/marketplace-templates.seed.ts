import 'dotenv/config';

import {
  readMarketplaceTemplateEnvironment,
  seedMarketplaceTemplates,
} from './marketplace-templates.runner';
import { createMarketplaceTemplateSeedContext } from './marketplace-templates.store';

async function main(): Promise<void> {
  const environment = readMarketplaceTemplateEnvironment(process.env);
  const { store, close } = await createMarketplaceTemplateSeedContext();
  try {
    const published = await seedMarketplaceTemplates(store, environment);
    console.log(
      published.length
        ? `Published templates: ${published.join(', ')}`
        : 'Marketplace templates already exist; no changes made.',
    );
  } finally {
    await close();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
