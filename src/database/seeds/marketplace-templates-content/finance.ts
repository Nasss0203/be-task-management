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

const expenses: [string, string, number, string, boolean][] = [
  ['Rent', 'Housing', 550, 'Transfer', true],
  ['Electricity bill', 'Housing', 50, 'Transfer', true],
  ['Weekly groceries', 'Food', 75, 'Card', true],
  ['Dinner with friends', 'Food', 30, 'Cash', false],
  ['Bus pass', 'Transport', 40, 'Card', true],
  ['Taxi in the rain', 'Transport', 12, 'Cash', false],
  ['Online course', 'Learning', 45, 'Card', true],
  ['Second-hand textbook', 'Learning', 15, 'Cash', false],
];

export const FINANCE_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'monthly-budget',
    name: 'Monthly Budget',
    description:
      'Plan income and spending by category, log expenses and close the month.',
    icon: '💰',
    categorySlug: 'finance',
    blocks: buildBlocks([
      callout(
        'Set the plan before the month starts and log expenses at least twice a week. Figures are examples only.',
      ),
      heading('Income'),
      table(
        ['Source', 'Expected', 'Received'],
        ['Salary', '1,800', '1,800'],
        ['Freelance work', '300', '150'],
      ),
      heading('Budget by category'),
      table(
        ['Category', 'Planned', 'Actual', 'Difference'],
        ['Housing', '600', '600', '0'],
        ['Food', '350', '280', '70'],
        ['Transport', '120', '95', '25'],
        ['Learning', '100', '60', '40'],
        ['Savings', '400', '400', '0'],
      ),
      heading('Rules for this month'),
      bullets(
        'Move savings on payday, not at month end',
        'Wait two days before unplanned purchases over 50',
        'Review subscriptions once',
      ),
      heading('Month close'),
      steps(
        'Match the log with bank statements',
        'Update the actual column',
        'Note the largest difference and why',
        'Adjust next month plan',
      ),
      todos(
        'All expenses logged',
        'Bills paid',
        'Savings transferred',
        'Next month plan drafted',
      ),
      divider(),
      toggle(
        'Reflection',
        ...bullets(
          'Which expense was worth it?',
          'Which would I skip next time?',
        ),
      ),
      quote('A budget is a plan to compare against, not a test to pass.'),
      heading('Expense log'),
      text('Add one row per purchase. The calendar view shows busy days.'),
    ]),
    database: {
      name: 'Expenses',
      properties: [
        { key: 'name', name: 'Expense', type: PropertyType.TITLE },
        {
          key: 'category',
          name: 'Category',
          type: PropertyType.SELECT,
          options: [
            { name: 'Housing', color: '#8B5CF6' },
            { name: 'Food', color: '#22C55E' },
            { name: 'Transport', color: '#3B82F6' },
            { name: 'Learning', color: '#EAB308' },
          ],
        },
        { key: 'amount', name: 'Amount', type: PropertyType.NUMBER },
        { key: 'date', name: 'Date', type: PropertyType.DATE },
        {
          key: 'method',
          name: 'Paid by',
          type: PropertyType.SELECT,
          options: [
            { name: 'Card', color: '#3B82F6' },
            { name: 'Cash', color: '#6B7280' },
            { name: 'Transfer', color: '#22C55E' },
          ],
        },
        { key: 'planned', name: 'Planned', type: PropertyType.CHECKBOX },
      ],
      views: [
        { name: 'Table', type: DatabaseViewType.TABLE },
        { name: 'Calendar', type: DatabaseViewType.CALENDAR },
      ],
      rows: expenses.map(
        ([name, category, amount, method, planned], index) => ({
          name,
          category,
          amount,
          method,
          planned,
          date: { daysFromToday: -index * 2 },
        }),
      ),
    },
  },
  {
    key: 'savings-goals',
    name: 'Savings Goal Planner',
    description:
      'Define savings goals, work out monthly contributions and check progress.',
    icon: '🏦',
    categorySlug: 'finance',
    blocks: buildBlocks([
      callout(
        'One page for what you are saving for and how far along you are. Figures are examples, not financial advice.',
        '🎯',
      ),
      heading('Why I am saving'),
      quote('Be ready for surprises and replace my laptop without borrowing.'),
      heading('Goals'),
      table(
        ['Goal', 'Target', 'Saved', 'Months left', 'Per month'],
        ['Emergency fund', '3,000', '1,200', '9', '200'],
        ['New laptop', '1,200', '500', '7', '100'],
        ['Short trip', '600', '150', '9', '50'],
      ),
      heading('How to work out the monthly amount'),
      steps(
        'Subtract what is saved from the target',
        'Count the months until the date you need it',
        'Divide the remainder by the months',
        'If it does not fit the budget, move the date',
      ),
      heading('Monthly check-in'),
      todos(
        'Transfer contributions on payday',
        'Update the saved column',
        'Check whether any date or target changed',
      ),
      heading('Progress log'),
      table(
        ['Month', 'Added', 'Total saved', 'Note'],
        ['January', '350', '1,500', 'On plan'],
        ['February', '350', '1,850', 'On plan'],
        ['March', '250', '2,100', 'Medical expense'],
      ),
      divider(),
      heading('If you fall behind'),
      toggle('Reduce', ...bullets('Pause the least urgent goal for a month')),
      toggle('Extend', ...bullets('Move the target date and recalculate')),
      toggle('Add', ...bullets('Direct one-off income to the closest goal')),
      text('Review this page on the first weekend of every month.'),
    ]),
    database: null,
  },
];
