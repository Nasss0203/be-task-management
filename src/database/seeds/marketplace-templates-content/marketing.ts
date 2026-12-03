import type { MarketplaceTemplateDefinition } from './blocks';
import { database, page } from './compact';

export const MARKETING_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'blog-post-draft',
    name: 'Blog Post Draft',
    description:
      'Brief, headline options, a full sample article, publishing checklist and short versions for social and email.',
    icon: '✍️',
    categorySlug: 'marketing',
    database: null,
    blocks: page(`
! Write the brief first, draft without editing, then run the checklist before publishing.
## Brief
| Item | Value
| Audience | Team leads at small companies
| Goal | 50 trial sign-ups in 30 days
| Main keyword | weekly team planning
| Call to action | Start a free workspace
## Headline options
1. Weekly planning that takes 20 minutes, not two hours
1. Why your Monday meeting runs long, and how to fix it
1. A one-page plan your team will actually read
## Article
Most weekly plans fail for a simple reason: **they list everything and decide nothing**. By Wednesday the list is stale, and by Friday nobody remembers what mattered.
## Start with one outcome
Pick the *single result* that would make the week worthwhile. Write it as something a customer could notice. "Improve onboarding" is a theme; "new users can invite a teammate without help" is an outcome.
## Limit work in progress
Give each person no more than two active items. Finishing beats starting, because unfinished work still costs attention. See [work in progress limits](https://en.wikipedia.org/wiki/Work_in_process) for the idea behind it.
## Review on Friday
Spend ten minutes on three questions: what shipped, what slipped and **what you will stop doing**. Carry over only what still matters.
> A plan is useful when it helps you say no.
Try it for two weeks. [Start a free workspace](https://example.com) and plan your next Monday in one page.
## Before publishing
[] Keyword appears in the title, first paragraph and one heading
[] Every claim has a source or an example
[] Images have alt text
[] Links open the right pages
[] Someone else has read it once
---
## Short versions
+ Social post
  Your weekly plan should fit on one page. One outcome, two active items each, ten minutes of review. Full guide in the first comment.
+ Email
  Subject: Make Monday planning shorter
  Hi, we wrote down the three habits that cut our planning meeting to twenty minutes. Read it and try one this week.
`),
  },
  {
    key: 'campaign-plan',
    name: 'Marketing Campaign Plan',
    description:
      'Goals, audience, message, voice, ready-to-edit copy and a publishing schedule.',
    icon: '📣',
    categorySlug: 'marketing',
    blocks: page(`
! One campaign, one audience, one message. Agree these before writing any copy.
## Goal and measures
| Measure | Today | Target
| Trial sign-ups per month | 120 | 180
| Landing page conversion | 2.1% | 3.5%
| Email click rate | 1.8% | 3%
## Audience
Operations lead at a 10 to 50 person company who tracks work in spreadsheets and chat.
- Pain: status is scattered and meetings are used to collect it
- Wants: one place the team updates without being asked
- Doubt: moving data will take weeks
## Key message
> See every project on one page, without asking anyone for an update.
## Voice
- **Do:** use concrete examples and short sentences
- **Do not:** promise results we cannot show
## Copy drafts
+ Landing headline
  Stop collecting status. Start seeing it.
+ Email one
  Subject: How many messages did it take to learn where the project stands?
  If the answer is more than one, a shared board can help. Here is a five minute setup.
+ Social post
  Three signs your team needs one source of truth. Number two surprised us.
## Launch checklist
[] Landing page reviewed on mobile
[] Tracking links tested
[] Support briefed on expected questions
[] Results review booked two weeks after launch
## Schedule
Every asset below has one owner and one publish date.
`),
    database: database(
      'Campaign assets',
      'Asset:title; Status:status; Channel:select:Email,Social,Blog,Ads; Publish date:date; Owner:person; Goal:text',
      'TABLE CALENDAR',
      `
Announcement blog post | Done | Blog | 0 || Explain the problem
Welcome email | In progress | Email | 3 || Drive first project
Launch social post | In progress | Social | 4 || Reach
Customer story | Not started | Blog | 9 || Build trust
Search ad set | Not started | Ads | 5 || Sign-ups
Follow-up email | Not started | Email | 10 || Recover drop-offs
Short demo video post | Not started | Social | 12 || Show setup
Results summary post | Not started | Blog | 21 || Share learning
`,
    ),
  },
];
