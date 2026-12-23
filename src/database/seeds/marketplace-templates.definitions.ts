import type { MarketplaceTemplateDefinition } from './marketplace-templates-content/blocks';
import { applyCategoryColors } from './marketplace-templates-content/category-colors';
import { EDUCATION_TEMPLATES } from './marketplace-templates-content/education';
import { FINANCE_TEMPLATES } from './marketplace-templates-content/finance';
import { PERSONAL_TEMPLATES } from './marketplace-templates-content/personal';
import { PROJECT_MANAGEMENT_TEMPLATES } from './marketplace-templates-content/project-management';
import { CONTENT_CREATION_TEMPLATES } from './marketplace-templates-content/content-creation';
import {
  ESPORTS_TEMPLATES,
  GAMING_TEMPLATES,
} from './marketplace-templates-content/games';
import {
  DESIGN_TEMPLATES,
  PERSONAL_EXTRA_TEMPLATES,
} from './marketplace-templates-content/life';
import { MARKETING_TEMPLATES } from './marketplace-templates-content/marketing';
import {
  EVENTS_TEMPLATES,
  HEALTH_FITNESS_TEMPLATES,
  HUMAN_RESOURCES_TEMPLATES,
} from './marketplace-templates-content/people';
import {
  BUSINESS_TEMPLATES,
  PRODUCTIVITY_TEMPLATES,
  TECHNOLOGY_TEMPLATES,
} from './marketplace-templates-content/work';

export type { MarketplaceTemplateDefinition };

export const MARKETPLACE_TEMPLATES: MarketplaceTemplateDefinition[] = [
  ...PROJECT_MANAGEMENT_TEMPLATES,
  ...EDUCATION_TEMPLATES,
  ...FINANCE_TEMPLATES,
  ...PERSONAL_TEMPLATES,
  ...ESPORTS_TEMPLATES,
  ...GAMING_TEMPLATES,
  ...BUSINESS_TEMPLATES,
  ...PRODUCTIVITY_TEMPLATES,
  ...TECHNOLOGY_TEMPLATES,
  ...DESIGN_TEMPLATES,
  ...MARKETING_TEMPLATES,
  ...PERSONAL_EXTRA_TEMPLATES,
  ...HEALTH_FITNESS_TEMPLATES,
  ...EVENTS_TEMPLATES,
  ...HUMAN_RESOURCES_TEMPLATES,
  ...CONTENT_CREATION_TEMPLATES,
].map(applyCategoryColors);
