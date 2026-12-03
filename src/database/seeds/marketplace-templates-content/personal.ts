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
  todos,
  toggle,
} from './blocks';

export const PERSONAL_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'weekly-planner',
    name: 'Weekly Planner',
    description:
      'Priorities, day-by-day plan, habit tracker and a guided weekly review.',
    icon: '🗒️',
    categorySlug: 'personal',
    blocks: buildBlocks([
      callout(
        'Plan one week at a time. Keep the list short enough to finish.',
        '🌱',
      ),
      heading('Top priorities'),
      todos(
        'The one thing that must happen',
        'Something that moves a long goal forward',
        'One thing for someone I care about',
      ),
      heading('Day by day'),
      table(
        ['Day', 'Main task', 'Appointment'],
        ['Monday', 'Plan the week', ''],
        ['Tuesday', 'Deep work block', 'Dentist 16:00'],
        ['Wednesday', 'Errands', ''],
        ['Thursday', 'Deep work block', ''],
        ['Friday', 'Clear small tasks', 'Dinner with family'],
        ['Weekend', 'Rest and review', ''],
      ),
      heading('Habits'),
      table(
        ['Habit', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        ['Exercise', '', '', '', '', ''],
        ['Read 20 minutes', '', '', '', '', ''],
        ['Sleep before 23:00', '', '', '', '', ''],
      ),
      heading('Planning routine'),
      steps(
        'Empty your head into a list',
        'Pick three priorities',
        'Put them on specific days',
      ),
      heading('Maybe later'),
      bullets('Sort old photos', 'Try a new recipe', 'Fix the desk lamp'),
      divider(),
      heading('Weekly review'),
      toggle('Wins', ...bullets('Finished the report two days early')),
      toggle('Lessons', ...bullets('Mornings are best for deep work')),
      toggle('Next week', ...todos('Block two mornings in advance')),
      quote('Done is more useful than perfectly planned.'),
    ]),
    database: null,
  },
];
