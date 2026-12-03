import { DatabaseViewType } from '../../../modules/database/domain/enums/database-view-type.enum';
import { PropertyType } from '../../../modules/database/domain/enums/property-type.enum';
import {
  buildBlocks,
  bullets,
  callout,
  divider,
  heading,
  type MarketplaceTemplateDefinition,
  quote,
  steps,
  table,
  text,
  todos,
  toggle,
} from './blocks';

const levels = [
  { name: 'High', color: '#EF4444' },
  { name: 'Medium', color: '#EAB308' },
  { name: 'Low', color: '#22C55E' },
];

const sprintItems: [string, string, string, number, number][] = [
  ['Write reset password user story', 'Done', 'High', 2, 0],
  ['Design reset password screens', 'Done', 'Medium', 3, 1],
  ['Create one-time reset token', 'In progress', 'High', 5, 3],
  ['Send reset email template', 'In progress', 'High', 3, 4],
  ['Build new password form', 'Not started', 'Medium', 3, 6],
  ['Rate limit reset requests', 'Not started', 'High', 2, 7],
  ['Test expired and reused links', 'Not started', 'Medium', 3, 8],
  ['Update help center article', 'Not started', 'Low', 1, 9],
];

const risks: [string, string, string, string, string][] = [
  [
    'Articles are not written in time',
    'In progress',
    'High',
    'Medium',
    'Assign two writers from support',
  ],
  [
    'Search returns poor results',
    'Not started',
    'High',
    'Medium',
    'Test with 30 real questions',
  ],
  [
    'Scope grows to include chat',
    'In progress',
    'Medium',
    'High',
    'Log requests for a later phase',
  ],
  [
    'Key developer unavailable',
    'Not started',
    'High',
    'Low',
    'Pair on core features',
  ],
  [
    'Design approval is delayed',
    'Done',
    'Medium',
    'Low',
    'Book review slots early',
  ],
  [
    'Contact form attracts spam',
    'Not started',
    'Low',
    'Medium',
    'Add rate limiting',
  ],
  [
    'Old links break at launch',
    'Not started',
    'Medium',
    'Medium',
    'Prepare redirects',
  ],
  [
    'Support team does not adopt it',
    'Not started',
    'High',
    'Low',
    'Include them in the beta',
  ],
];

export const PROJECT_MANAGEMENT_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'sprint-board',
    name: 'Sprint Board',
    description:
      'Run a two-week sprint: goal, capacity, ceremonies, a task board and a retrospective.',
    icon: '🚀',
    categorySlug: 'project-management',
    blocks: buildBlocks([
      callout(
        'Fill in the goal and capacity at sprint planning, update the board daily, and finish with the retrospective.',
        '🧭',
      ),
      heading('Sprint goal'),
      quote('Customers can reset their password without contacting support.'),
      text('Success signals for this sprint:'),
      bullets(
        'Reset email arrives within one minute',
        'Reset link expires after 30 minutes and works only once',
        'Support tickets about passwords drop in the following week',
      ),
      heading('Capacity'),
      table(
        ['Member', 'Role', 'Available days', 'Focus points'],
        ['Alex', 'Backend', '9', '13'],
        ['Sam', 'Frontend', '8', '11'],
        ['Robin', 'QA', '6', '8'],
      ),
      heading('Ceremonies'),
      steps(
        'Planning on day 1: agree the goal and pull tasks',
        'Daily stand-up: blockers first, status second',
        'Review on day 10: demo only what is done',
        'Retrospective right after the review',
      ),
      heading('Definition of done'),
      todos(
        'Code reviewed and merged',
        'Automated tests pass in CI',
        'Acceptance criteria checked by QA',
        'Release note written',
      ),
      divider(),
      heading('Retrospective'),
      toggle('What went well', ...bullets('Scope stayed stable after day 3')),
      toggle(
        'What to improve',
        ...bullets('Review requests waited longer than one day'),
      ),
      toggle(
        'Actions for next sprint',
        ...todos('Set a review rotation', 'Split stories above 8 points'),
      ),
    ]),
    database: {
      name: 'Sprint backlog items',
      properties: [
        { key: 'name', name: 'Name', type: PropertyType.TITLE },
        { key: 'status', name: 'Status', type: PropertyType.STATUS },
        { key: 'assignee', name: 'Assignee', type: PropertyType.PERSON },
        {
          key: 'priority',
          name: 'Priority',
          type: PropertyType.SELECT,
          options: levels,
        },
        { key: 'points', name: 'Points', type: PropertyType.NUMBER },
        { key: 'due', name: 'Due date', type: PropertyType.DATE },
      ],
      views: [
        { name: 'Board', type: DatabaseViewType.BOARD },
        { name: 'Table', type: DatabaseViewType.TABLE },
      ],
      rows: sprintItems.map(([name, status, priority, points, day]) => ({
        name,
        status,
        priority,
        points,
        due: { daysFromToday: day },
      })),
    },
  },
  {
    key: 'project-kickoff',
    name: 'Project Kickoff Plan',
    description:
      'Align a new project on scope, roles, milestones, communication and risks.',
    icon: '🧩',
    categorySlug: 'project-management',
    blocks: buildBlocks([
      callout('Complete this page before the first sprint starts.', '📌'),
      heading('Background'),
      text(
        'The support team spends hours each week answering questions that customers could solve themselves.',
      ),
      heading('Scope'),
      toggle(
        'In scope',
        ...bullets('Searchable help center', 'Contact form with categories'),
      ),
      toggle('Out of scope', ...bullets('Live chat', 'Translating articles')),
      heading('Roles and responsibilities'),
      table(
        ['Role', 'Person', 'Decides'],
        ['Sponsor', 'Jordan', 'Budget and launch date'],
        ['Project lead', 'Alex', 'Plan and priorities'],
        ['Designer', 'Sam', 'User experience'],
        ['Developer', 'Robin', 'Technical approach'],
      ),
      heading('Milestones'),
      steps(
        'Week 1: requirements signed off',
        'Week 3: clickable design reviewed',
        'Week 6: beta with the support team',
        'Week 8: public launch',
      ),
      heading('Communication'),
      bullets(
        'Weekly status note every Friday',
        'Decisions are recorded on this page',
        'Blockers raised within one working day',
      ),
      divider(),
      heading('Kickoff checklist'),
      todos(
        'Sponsor approved the scope',
        'Team has access to repositories and tools',
        'Success metric and baseline recorded',
        'Risk owners assigned',
      ),
      heading('Risk register'),
      text('Review open risks weekly and give each one a single owner.'),
    ]),
    database: {
      name: 'Risks',
      properties: [
        { key: 'name', name: 'Risk', type: PropertyType.TITLE },
        { key: 'status', name: 'Status', type: PropertyType.STATUS },
        {
          key: 'impact',
          name: 'Impact',
          type: PropertyType.SELECT,
          options: levels,
        },
        {
          key: 'likelihood',
          name: 'Likelihood',
          type: PropertyType.SELECT,
          options: levels,
        },
        { key: 'mitigation', name: 'Mitigation', type: PropertyType.TEXT },
        { key: 'review', name: 'Next review', type: PropertyType.DATE },
      ],
      views: [
        { name: 'Table', type: DatabaseViewType.TABLE },
        { name: 'Board', type: DatabaseViewType.BOARD },
      ],
      rows: risks.map(
        ([name, status, impact, likelihood, mitigation], index) => ({
          name,
          status,
          impact,
          likelihood,
          mitigation,
          review: { daysFromToday: index + 3 },
        }),
      ),
    },
  },
];
