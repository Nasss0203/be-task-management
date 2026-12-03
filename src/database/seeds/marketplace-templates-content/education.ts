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

const assignments: [string, string, string, number, number][] = [
  ['Problem set 1', 'Math', 'Assignment', 3, 5],
  ['Build a small REST API', 'Programming', 'Assignment', 7, 15],
  ['Vocabulary quiz', 'English', 'Quiz', 10, 5],
  ['Derivatives quiz', 'Math', 'Quiz', 14, 10],
  ['Reading response essay', 'English', 'Assignment', 18, 10],
  ['Database design lab', 'Programming', 'Assignment', 21, 10],
  ['Midterm exam', 'Math', 'Exam', 30, 30],
  ['Final project demo', 'Programming', 'Exam', 55, 40],
];

export const EDUCATION_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'study-planner',
    name: 'Study Planner',
    description:
      'Plan a semester: goals, weekly timetable, assignments, exam preparation and weekly review.',
    icon: '📚',
    categorySlug: 'education',
    blocks: buildBlocks([
      callout(
        'Add every deadline as soon as you hear about it, then plan study blocks around them.',
      ),
      heading('Semester goals'),
      todos(
        'Submit every assignment one day early',
        'Score at least 8 out of 10 in Programming',
        'Learn 15 new English words each week',
      ),
      heading('Weekly timetable'),
      table(
        ['Day', 'Morning', 'Afternoon', 'Evening'],
        ['Monday', 'Math class', 'Problem practice', 'Vocabulary'],
        ['Tuesday', 'Programming class', 'Lab work', 'Rest'],
        ['Wednesday', 'English class', 'Math review', 'Side project'],
        ['Thursday', 'Math class', 'Programming practice', 'Vocabulary'],
        ['Friday', 'Group study', 'Weekly review', 'Rest'],
      ),
      heading('How to study a topic'),
      steps(
        'Preview the chapter for ten minutes',
        'Work in 25 minute focus blocks',
        'Close the book and write what you remember',
        'Return to weak points two days later',
      ),
      heading('Exam preparation'),
      toggle('Two weeks before', ...todos('List topics and rate confidence')),
      toggle('One week before', ...todos('Solve a past paper under time')),
      toggle('The day before', ...todos('Read summary notes and sleep early')),
      divider(),
      heading('Weekly review'),
      bullets(
        'What did I finish this week?',
        'Which topic still feels unclear?',
        'What will I change next week?',
      ),
      quote('Short, regular sessions beat one long night.'),
      heading('Assignments'),
      text('Track every deadline below and check the calendar view weekly.'),
    ]),
    database: {
      name: 'Assignments and exams',
      properties: [
        { key: 'name', name: 'Name', type: PropertyType.TITLE },
        {
          key: 'course',
          name: 'Course',
          type: PropertyType.SELECT,
          options: [
            { name: 'Math', color: '#3B82F6' },
            { name: 'Programming', color: '#8B5CF6' },
            { name: 'English', color: '#EC4899' },
          ],
        },
        {
          key: 'kind',
          name: 'Kind',
          type: PropertyType.SELECT,
          options: [
            { name: 'Assignment', color: '#3B82F6' },
            { name: 'Quiz', color: '#EAB308' },
            { name: 'Exam', color: '#EF4444' },
          ],
        },
        { key: 'due', name: 'Due date', type: PropertyType.DATE },
        { key: 'weight', name: 'Weight (%)', type: PropertyType.NUMBER },
        { key: 'done', name: 'Done', type: PropertyType.CHECKBOX },
      ],
      views: [
        { name: 'Table', type: DatabaseViewType.TABLE },
        { name: 'Calendar', type: DatabaseViewType.CALENDAR },
      ],
      rows: assignments.map(([name, course, kind, day, weight]) => ({
        name,
        course,
        kind,
        weight,
        due: { daysFromToday: day },
        done: false,
      })),
    },
  },
  {
    key: 'lecture-notes',
    name: 'Lecture Notes',
    description:
      'Cornell style notes with cues, key concepts, a worked example and self-test questions.',
    icon: '📝',
    categorySlug: 'education',
    blocks: buildBlocks([
      callout(
        'Take notes during class, add cues the same day and test yourself two days later.',
        '🎓',
      ),
      heading('Lecture details'),
      table(
        ['Course', 'Topic', 'Lecturer', 'Week'],
        ['Data Structures', 'Binary search', 'Dr. Lee', '4'],
      ),
      heading('Learning objectives'),
      bullets(
        'Explain why binary search needs sorted data',
        'Trace the algorithm by hand',
        'State its time complexity',
      ),
      heading('Cues and notes'),
      table(
        ['Cue', 'Notes'],
        ['Precondition?', 'The collection must be sorted'],
        ['Key idea?', 'Halve the search range each step'],
        ['Cost?', 'O(log n) time, O(1) space when iterative'],
        ['Common bug?', 'Wrong loop bounds skip the last element'],
      ),
      heading('Worked example'),
      text('Find 23 in [4, 8, 15, 16, 23, 42].'),
      steps(
        'Middle is 15: 23 is larger, keep the right half',
        'Middle of [16, 23, 42] is 23: found',
      ),
      heading('Self test'),
      toggle(
        'How many steps for one million items at most?',
        text('About 20, because 2 to the power of 20 is just over a million.'),
      ),
      toggle(
        'When is linear search the better choice?',
        text('For small or unsorted data searched only once.'),
      ),
      divider(),
      heading('Summary'),
      quote('Sorted data lets each comparison discard half of what is left.'),
      heading('After class'),
      todos(
        'Rewrite unclear notes',
        'Implement the algorithm without looking',
        'Add questions for office hours',
      ),
    ]),
    database: null,
  },
];
