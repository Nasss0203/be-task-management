import type { MarketplaceTemplateDefinition } from './blocks';
import { database, page } from './compact';

export const BUSINESS_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'business-plan',
    name: 'One Page Business Plan',
    description:
      'Problem, customer, offer, revenue, costs, risks and the next experiments.',
    icon: '🏢',
    categorySlug: 'business',
    database: null,
    blocks: page(`
! Replace every guess with evidence as you learn.
## Problem
Small cafes lose sales because they run out of popular items in the afternoon.
## Customer
- Owner-run cafes with one or two locations
- Orders are placed from memory
## Offer
> A daily order suggestion based on last week's sales.
## Revenue and costs
| Line | Monthly
| Subscription per cafe | 25
| Target cafes in year one | 80
| Hosting and tools | 300
| Support time | 900
## Assumptions to test
1. Owners will upload sales data weekly
1. Suggestions reduce stock-outs
1. They will pay after a one month trial
## Next experiments
[] Interview ten owners
[] Run a manual version for two cafes
[] Measure stock-outs before and after
## Risks
+ Data is messy
  Start with a simple spreadsheet import.
+ Owners do not trust suggestions
  Show the numbers behind each one.
---
Review this page every month and date each change.
`),
  },
  {
    key: 'client-projects',
    name: 'Client Project Tracker',
    description:
      'How to run client work, with a pipeline of projects, values and deadlines.',
    icon: '💼',
    categorySlug: 'business',
    blocks: page(`
! Update the board before the Monday meeting.
## Stages
| Stage | Exit condition
| Not started | Scope signed
| In progress | Deliverables approved
| Done | Final invoice sent
## Starting a project
1. Confirm scope in writing
1. Agree one contact person
1. Set milestones and payment dates
## Weekly client update
- What was finished
- What comes next
- What we need from you
## Quality checklist
[] Scope changes recorded
[] Time logged
[] Invoice matches agreement
[] Feedback requested
+ Handling a scope change
  Write the extra work, cost and new date before starting it.
> No surprises is a service.
## Projects
Values are examples.
`),
    database: database(
      'Client projects',
      'Project:title; Status:status; Client:text; Value:number; Due date:date; Priority:select:High,Medium,Low',
      'BOARD TABLE',
      `
Website refresh | In progress | Green Leaf Co | 4200 | 12 | High
Booking form | Done | Studio Nine | 900 | -5 | Medium
Brand guide | In progress | Harbor Foods | 2500 | 20 | Medium
Online menu | Not started | Corner Cafe | 700 | 25 | Low
Annual report layout | Not started | Bright Trust | 1800 | 40 | Medium
Support retainer | In progress | Studio Nine | 600 | 7 | Low
Event landing page | Not started | Open Fair | 1100 | 18 | High
Photo library setup | Done | Harbor Foods | 450 | -12 | Low
`,
    ),
  },
];

export const PRODUCTIVITY_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'daily-focus',
    name: 'Daily Focus Page',
    description:
      'Choose one priority, block focus time, capture distractions and close the day.',
    icon: '⏱️',
    categorySlug: 'productivity',
    database: null,
    blocks: page(`
! Fill the top of this page before opening messages.
## Today's one thing
> Finish the first draft of the proposal.
## Also today
[] Reply to the two waiting reviews
[] Book the meeting room
[] Send the weekly numbers
## Time blocks
| Time | Block
| 09:00 | Deep work on the draft
| 10:45 | Messages
| 11:15 | Reviews
| 14:00 | Deep work
| 16:30 | Close the day
## Focus rules
- Phone in another room
- One tab for the task
- 50 minutes work, 10 minutes break
## Parking lot
- Idea for onboarding checklist
## Shutdown routine
1. Check what is unfinished
1. Choose tomorrow's one thing
1. Close every tab
+ If the day gets interrupted
  Keep only the one thing and move the rest.
`),
  },
  {
    key: 'habit-goals',
    name: 'Quarterly Goal System',
    description:
      'Turn quarterly goals into actions, review them weekly and drop what no longer matters.',
    icon: '📈',
    categorySlug: 'productivity',
    blocks: page(`
! Three goals at most per quarter.
## Goals
| Goal | Measure | Target
| Ship the portfolio | Pages published | 5
| Get fitter | Workouts | 30
| Read more | Books | 6
## Writing a good action
- Starts with a verb
- Fits in one sitting
- Has a date
## Weekly review
1. Mark what moved
1. Pick next actions for each goal
1. Remove stale items
## Review checklist
[] Inbox emptied
[] Calendar checked for two weeks
[] One goal reconsidered
+ When to drop a goal
  After three weeks with no action and no wish to restart.
---
> Direction first, speed second.
## Actions
Group by status to see what is stuck.
`),
    database: database(
      'Actions',
      'Action:title; Status:status; Goal:select:Portfolio,Fitness,Reading; Due date:date; Effort:number; Priority:select:High,Medium,Low',
      'BOARD CALENDAR',
      `
Draft the about page | Done | Portfolio | -3 | 1 | Medium
Write first case study | In progress | Portfolio | 4 | 3 | High
Schedule three workouts | Done | Fitness | -1 | 1 | Medium
Run five kilometres | Not started | Fitness | 9 | 2 | Low
Finish current book | In progress | Reading | 6 | 2 | Low
Collect project screenshots | Not started | Portfolio | 8 | 2 | Medium
Choose next two books | Not started | Reading | 11 | 1 | Low
Publish the portfolio | Not started | Portfolio | 35 | 5 | High
`,
    ),
  },
];

export const TECHNOLOGY_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'tech-design-doc',
    name: 'Technical Design Document',
    description:
      'Context, goals, proposed design, alternatives, risks and rollout for a change.',
    icon: '🛠️',
    categorySlug: 'technology',
    database: null,
    blocks: page(`
! Get comments before writing code, not after.
## Context
Exports run inside the request and time out for large workspaces.
## Goals
- Exports of any size finish
- Users can see progress
## Non-goals
- New export formats
## Proposed design
1. The API records an export job and returns its id
1. A worker builds the file and uploads it
1. The user is notified with a link that expires
## Data model
| Field | Type | Note
| id | uuid | primary key
| status | enum | queued, running, done, failed
| file_key | text | set when done
## Alternatives considered
+ Raise the request timeout
  Simple, but large exports would still fail.
+ Stream the response
  No retry if the connection drops.
## Risks
- Duplicate jobs: one active job per workspace
## Rollout checklist
[] Migration reviewed
[] Metrics and alerts added
[] Feature flag ready
[] Rollback steps written
> Decide with trade-offs written down.
`),
  },
  {
    key: 'incident-log',
    name: 'Incident Response Log',
    description:
      'Severity levels, response steps, postmortem outline and a record of incidents.',
    icon: '🚨',
    categorySlug: 'technology',
    blocks: page(`
! During an incident: restore service first, explain later.
## Severity
| Level | Meaning | Response
| SEV1 | Service down | Immediately
| SEV2 | Major feature broken | Within 30 minutes
| SEV3 | Minor impact | Next working day
## Response steps
1. Name an incident lead
1. State impact in one sentence
1. Roll back or disable before debugging deeply
1. Post updates every 30 minutes
## Postmortem outline
- Timeline
- Root cause
- What detected it
- Actions with owners
## After resolution
[] Customers informed
[] Postmortem scheduled
[] Actions added to the backlog
+ Blameless rule
  Describe what the system allowed, not who failed.
---
## Incidents
Sort by severity during reviews.
`),
    database: database(
      'Incident records',
      'Incident:title; Status:status; Severity:select:SEV1,SEV2,SEV3; Date:date; Minutes down:number; Service:text',
      'TABLE BOARD',
      `
Login errors after release | Done | SEV2 | -30 | 25 | Auth
Slow search | Done | SEV3 | -21 | 0 | Search
Database disk nearly full | Done | SEV2 | -15 | 0 | Database
Email delay | Done | SEV3 | -9 | 0 | Mail
Upload failures | In progress | SEV2 | -2 | 40 | Storage
Webhook retries piling up | In progress | SEV3 | -1 | 0 | Billing
Certificate renewal reminder | Not started | SEV3 | 10 | 0 | Gateway
Failover drill | Not started | SEV3 | 18 | 0 | Database
`,
    ),
  },
];
