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
  {
    key: 'product-launch-plan',
    name: 'Product Launch Plan',
    description:
      'Launch goal, positioning, phases, go or no-go checklist and a task plan by channel.',
    icon: '🚀',
    categorySlug: 'marketing',
    blocks: page(`
! Agree the launch date only after the go or no-go checklist has an owner for every line.
## Launch summary
| Item | Value
| Product | Shared project dashboard
| Audience | Existing team plan customers
| Launch goal | 200 workspaces try it in two weeks
| Owner | Product marketing
## Positioning
> For team leads who chase updates, the dashboard shows every project on one screen.
- **Problem:** status lives in chat and meetings
- **Benefit:** one view that updates itself
- **Proof:** results from the beta group
## Phases
| Phase | Weeks | Exit condition
| Prepare | 1 to 2 | Message and assets approved
| Beta | 3 to 4 | Ten teams give feedback
| Launch | 5 | Announcement published
| Follow up | 6 to 7 | Results reviewed
## Go or no-go
[] Critical bugs closed
[] Help article published
[] Support team trained
[] Tracking verified
[] Rollback plan agreed
## Risks
+ The feature slips
  Move the announcement, not the quality bar.
+ Low interest in week one
  Send a follow-up with one concrete use case.
---
## Launch tasks
Use the board for progress and the calendar for dates.
`),
    database: database(
      'Launch work',
      'Task:title; Status:status; Channel:select:Product,Email,Web,Social,Support; Due date:date; Owner:person; Priority:select:High,Medium,Low',
      'BOARD CALENDAR',
      `
Write positioning statement | Done | Product | -7 || High
Recruit beta teams | Done | Product | -3 || High
Draft announcement email | In progress | Email | 4 || High
Build landing page | In progress | Web | 8 || High
Record short demo | Not started | Social | 12 || Medium
Publish help article | Not started | Support | 15 || Medium
Schedule social posts | Not started | Social | 18 || Low
Review launch results | Not started | Product | 35 || Medium
`,
    ),
  },
  {
    key: 'marketing-strategy',
    name: 'Marketing Strategy',
    description:
      'Situation, goals, segments, positioning, channels, budget and a quarterly review.',
    icon: '🧭',
    categorySlug: 'marketing',
    database: null,
    blocks: page(`
! Revisit once a quarter. Change the plan when the evidence changes, and note why.
## Where we are
Most new users come from word of mouth. Search brings visits but few sign-ups.
## Goals for the year
1. Double qualified sign-ups
1. Raise trial to paid from 6% to 9%
1. Publish one customer story a month
## Segments
| Segment | Need | Priority
| Small agencies | See client work in one place | High
| Student teams | Free and simple | Medium
| Larger companies | Permissions and audit | Later
## Positioning
> The workspace a small team can set up in an afternoon.
## Channels
| Channel | Role | Measure
| Search content | Attract | Qualified visits
| Email | Activate | First project created
| Community | Trust | Referrals
## Budget
| Line | Share
| Content | 45%
| Tools | 20%
| Events | 20%
| Experiments | 15%
## Principles
- Fix activation before buying more traffic
- One experiment per channel at a time
## Quarterly review
[] Compare results with goals
[] Stop what does not work
[] Choose next experiments
+ What we will not do
  Discounts that train people to wait.
`),
  },
  {
    key: 'brand-guidelines',
    name: 'Brand Guidelines',
    description:
      'Brand story, voice, colours, typography, logo rules and a review checklist.',
    icon: '🎨',
    categorySlug: 'marketing',
    database: null,
    blocks: page(`
! Replace the example values with your own, then link this page wherever content is produced.
## Who we are
> We help small teams finish what they start.
## Voice
- **Clear:** say the thing in plain words
- **Honest:** no promise without proof
- **Helpful:** end with a next step
## Say and avoid
| Say | Avoid
| Set up in minutes | Revolutionary platform
| Your team sees the same page | Seamless synergy
| Try it free | Act now before it is gone
## Colours
| Name | Hex | Use
| Ink | #1F2937 | Text
| Blue | #2563EB | Primary action
| Sand | #F5F1E8 | Background
## Typography
| Role | Font | Size
| Heading | Inter Bold | 32
| Body | Inter Regular | 16
## Logo rules
1. Keep clear space around the logo
1. Use the dark version on light backgrounds
1. Do not stretch, rotate or recolour
## Before publishing
[] Voice checked
[] Contrast readable
[] Correct logo file
[] Images licensed
+ Asking for an exception
  Describe the case and ask the brand owner first.
`),
  },
  {
    key: 'social-media-planner',
    name: 'Social Media Planner',
    description:
      'Content pillars, weekly rhythm, caption drafts, approval steps and a post schedule.',
    icon: '📱',
    categorySlug: 'marketing',
    blocks: page(`
! Plan two weeks ahead and leave one slot free for timely posts.
## Content pillars
| Pillar | Purpose | Share
| How-to | Teach | 40%
| Customer stories | Build trust | 30%
| Behind the scenes | Show people | 20%
| Offers | Convert | 10%
## Weekly rhythm
- Tuesday: how-to
- Thursday: story or behind the scenes
## Caption drafts
+ How-to
  Three steps to a calmer Monday: pick one outcome, name owners, review Friday.
+ Customer story
  A five person studio stopped asking for updates. Here is the page they use.
## Approval steps
1. Draft with image and link
1. Peer review for facts and tone
1. Schedule
1. Reply to comments within one day
## Monthly check
[] Best and worst post noted
[] Pillar mix reviewed
[] Next month themes chosen
> Useful beats frequent.
## Schedule
One row per post.
`),
    database: database(
      'Posts',
      'Post:title; Status:status; Platform:select:LinkedIn,Facebook,Instagram; Publish date:date; Pillar:select:How-to,Story,Behind the scenes,Offer; Owner:person',
      'TABLE CALENDAR',
      `
Monday planning tips | Done | LinkedIn | -5 | How-to
Studio story | Done | Facebook | -3 | Story
Our desk setup | In progress | Instagram | 1 | Behind the scenes
Board view walkthrough | In progress | LinkedIn | 3 | How-to
Student team story | Not started | Facebook | 8 | Story
Trial reminder | Not started | LinkedIn | 10 | Offer
Release day photos | Not started | Instagram | 15 | Behind the scenes
Template tips | Not started | LinkedIn | 17 | How-to
`,
    ),
  },
];
