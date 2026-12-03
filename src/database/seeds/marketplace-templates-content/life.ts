import type { MarketplaceTemplateDefinition } from './blocks';
import { database, page } from './compact';

export const DESIGN_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'design-brief',
    name: 'Design Brief',
    description:
      'Problem, users, constraints, visual direction, deliverables and critique questions.',
    icon: '🎨',
    categorySlug: 'design',
    database: null,
    blocks: page(`
! Agree on the problem before showing any screen.
## Problem
New users cannot tell what to do on an empty dashboard.
## Users
- First time visitors on a laptop
- Returning users who skipped setup
## Constraints
| Area | Limit
| Timeline | Two weeks
| Components | Existing library
| Accessibility | WCAG AA contrast
## Direction
> Calm, clear and one obvious next step.
## Deliverables
1. Empty state for three screens
1. Mobile layout
1. Short interaction notes
## Critique questions
- What would you click first?
- What is unnecessary?
## Handoff checklist
[] All states drawn: empty, loading, error
[] Keyboard order described
[] Copy reviewed
[] Assets exported
+ Out of scope
  New brand colours.
`),
  },
  {
    key: 'design-requests',
    name: 'Design Request Queue',
    description:
      'How to ask for design work, plus a queue with type, priority and due date.',
    icon: '🖌️',
    categorySlug: 'design',
    blocks: page(`
! Requests without a goal and a deadline are sent back with questions.
## What to include
- The goal
- Where it will be used
- Sizes and format
## How we prioritise
| Priority | Meaning
| High | Blocks a release
| Medium | Planned work
| Low | Nice to have
## Process
1. Triage twice a week
1. Sketch and confirm direction
1. Deliver and collect feedback once
## Definition of done
[] Matches the brief
[] Checked in light and dark
[] Source file linked
+ Feedback guide
  Say what is not working for the user, then why.
> Fewer requests, finished well.
## Queue
Move cards as the work advances.
`),
    database: database(
      'Requests',
      'Request:title; Status:status; Type:select:UI,Illustration,Print,Social; Priority:select:High,Medium,Low; Due date:date; Requester:text',
      'BOARD TABLE',
      `
Onboarding screens | In progress | UI | High | 5 | Product
Release banner | In progress | Social | Medium | 3 | Marketing
Error illustrations | Not started | Illustration | Low | 15 | Support
Event poster | Not started | Print | Medium | 12 | Community
Settings redesign | Not started | UI | Medium | 25 | Product
Team stickers | Not started | Print | Low | 30 | People
Pricing page refresh | Done | UI | High | -4 | Marketing
Icon set cleanup | Done | Illustration | Low | -9 | Design
`,
    ),
  },
];

export const PERSONAL_EXTRA_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'travel-plan',
    name: 'Travel Planner',
    description:
      'Trip overview, documents, packing list, daily plan and bookings with costs.',
    icon: '🧳',
    categorySlug: 'personal',
    blocks: page(`
! Keep booking references here, never card numbers or passport numbers.
## Trip overview
| Item | Value
| Destination | Da Nang
| Length | 4 days
| Budget | 300
## Daily plan
| Day | Morning | Afternoon
| 1 | Arrive | Beach walk
| 2 | Old town | Food tour
| 3 | Mountain trip | Rest
| 4 | Market | Fly home
## Before leaving
[] Check document expiry dates
[] Save offline maps
[] Tell someone the itinerary
## Packing
- Light clothes and a rain layer
- Charger and power bank
- Personal medicine
## On return
[] Note what to pack differently
[] Settle shared expenses
+ If plans change
  Check cancellation terms before rebooking.
> Leave one afternoon unplanned.
## Bookings
Amounts are examples.
`),
    database: database(
      'Bookings',
      'Booking:title; Status:status; Kind:select:Transport,Stay,Activity,Food; Date:date; Cost:number; Paid:check',
      'TABLE CALENDAR',
      `
Flight out | Done | Transport | 20 | 60 | yes
Hotel, three nights | Done | Stay | 20 | 110 | yes
Airport pickup | In progress | Transport | 20 | 10 | no
Food tour | Not started | Activity | 21 | 25 | no
Mountain tickets | Not started | Activity | 22 | 35 | no
Dinner reservation | Not started | Food | 22 | 20 | no
Local market visit | Not started | Food | 23 | 15 | no
Flight home | Done | Transport | 23 | 55 | yes
`,
    ),
  },
];
