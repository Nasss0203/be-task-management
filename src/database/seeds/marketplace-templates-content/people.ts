import type { MarketplaceTemplateDefinition } from './blocks';
import { database, page } from './compact';

export const HEALTH_FITNESS_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'workout-log',
    name: 'Workout Log',
    description:
      'Weekly routine, warm-up, session records and a simple progress review.',
    icon: '🏋️',
    categorySlug: 'health-fitness',
    blocks: page(`
! This is a tracking template, not medical advice. Ask a professional if you have pain or a health condition.
## Weekly routine
| Day | Focus
| Monday | Full body strength
| Wednesday | Easy cardio
| Friday | Full body strength
## Warm-up
1. Five minutes of easy movement
1. Joint circles
1. One light set of the first exercise
## Principles
- Stop if something hurts sharply
- Increase gradually
- Rest days are part of the plan
## Monthly review
[] Sessions completed
[] One thing that felt easier
[] Adjust next month
+ Short on time
  Do one round of the main exercises.
> Showing up matters more than a perfect session.
## Sessions
Record how it felt, not only the numbers.
`),
    database: database(
      'Training sessions',
      'Session:title; Status:status; Date:date; Type:select:Strength,Cardio,Mobility; Minutes:number; Feeling:select:Good,Okay,Tired',
      'TABLE CALENDAR',
      `
Full body A | Done | -9 | Strength | 40 | Good
Easy walk | Done | -7 | Cardio | 30 | Good
Full body B | Done | -5 | Strength | 45 | Tired
Stretching | Done | -3 | Mobility | 20 | Good
Full body A | In progress | 0 | Strength | 40 | Okay
Cycling | Not started | 2 | Cardio | 35
Full body B | Not started | 4 | Strength | 45
Mobility flow | Not started | 6 | Mobility | 20
`,
    ),
  },
  {
    key: 'wellbeing-journal',
    name: 'Wellbeing Journal',
    description:
      'Morning and evening prompts, sleep and energy notes and a weekly reflection.',
    icon: '🌿',
    categorySlug: 'health-fitness',
    database: null,
    blocks: page(`
! A private journal, not a diagnosis. Reach out to someone you trust or a professional when you need help.
## Morning
- How did I sleep?
- What do I need today?
## Evening
- One thing that went well
- One thing I can leave for tomorrow
## Week at a glance
| Day | Sleep hours | Energy | Note
| Mon | 7 | Medium | Long day
| Tue | 8 | High | Walked at lunch
| Wed | 6 | Low | Late screen time
## Small habits
[] Water with each meal
[] Ten minutes outside
[] Screens off before bed
## When stressed
1. Pause and breathe slowly
1. Name what is in your control
1. Do the smallest next step
+ People I can contact
  Add names you trust.
> Notice patterns without judging them.
`),
  },
];

export const EVENTS_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'event-plan',
    name: 'Event Planning Board',
    description:
      'Event goal, budget, run of show and a task board with owners and dates.',
    icon: '🎪',
    categorySlug: 'events',
    blocks: page(`
! Lock the date and venue before announcing.
## Goal
> Bring 80 students together to share project work.
## Budget
| Item | Planned
| Venue | 200
| Refreshments | 150
| Printing | 40
## Run of show
1. 08:30 setup and sound check
1. 09:00 doors open
1. 09:30 talks
1. 11:00 project booths
1. 12:00 close and clean-up
## Roles
- Host: keeps time
- Logistics: room and equipment
- Welcome desk: check-in
## Day-of checklist
[] Projector and adapters tested
[] Signs placed
[] Emergency contact shared
+ Rain or low turnout
  Move booths indoors and shorten the talks.
## Tasks
Use the calendar to spot crowded days.
`),
    database: database(
      'Event tasks',
      'Task:title; Status:status; Area:select:Venue,Program,Marketing,Logistics; Due date:date; Owner:person; Cost:number',
      'BOARD CALENDAR',
      `
Book the hall | Done | Venue | -10 || 200
Invite speakers | Done | Program | -6 || 0
Open registration | In progress | Marketing | 1 || 0
Design poster | In progress | Marketing | 3 || 40
Order refreshments | Not started | Logistics | 12 || 150
Confirm equipment | Not started | Logistics | 14 || 0
Print schedule | Not started | Program | 18 || 10
Send feedback form | Not started | Program | 22 || 0
`,
    ),
  },
  {
    key: 'event-invitation',
    name: 'Event Announcement Kit',
    description:
      'Invitation text, reminder and thank-you messages, guest FAQ and send checklist.',
    icon: '💌',
    categorySlug: 'events',
    database: null,
    blocks: page(`
! Edit the facts once, then copy them into each message.
## Event facts
| Item | Value
| Name | Project Showcase
| Date | Saturday morning
| Place | Building B, room 201
| Registration | Closes three days before
## Invitation
You are invited to the **Project Showcase**. See what students built this term, ask questions and meet the teams. Entry is free; please register so we can prepare enough seats.
## Reminder
See you **tomorrow**. Doors open at 09:00. Bring your registration email.
## Thank you
Thank you for coming. Tell us what to keep and what to change in the [feedback form](https://example.com).
## Guest questions
+ Is there parking?
  Yes, behind Building B.
+ Can I bring a friend?
  Yes, if they register.
## Send checklist
[] Date and place double-checked
[] Links tested
[] Test message sent to the team
[] Unsubscribe option included
- Send the invitation two weeks ahead
- Send the reminder one day ahead
`),
  },
];

export const HUMAN_RESOURCES_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'hiring-pipeline',
    name: 'Hiring Pipeline',
    description:
      'Role scorecard, interview stages, fair evaluation notes and a candidate board.',
    icon: '🧑‍💼',
    categorySlug: 'human-resources',
    blocks: page(`
! Store only what the hiring decision needs, and limit who can open this page.
## Role scorecard
| Skill | Weight
| Problem solving | 40%
| Communication | 30%
| Role knowledge | 30%
## Stages
1. Screening call
1. Practical exercise
1. Team interview
1. Offer
## Fair interviewing
- Ask every candidate the same core questions
- Score before discussing
- Judge the work, not the background
## Interviewer checklist
[] Read the scorecard
[] Prepare questions
[] Write feedback the same day
+ Rejection message
  Thank you for your time. We will not move forward, and we appreciate the effort you put in.
> Every candidate should know what happens next.
## Candidates
Names below are fictional.
`),
    database: database(
      'Candidates',
      'Candidate:title; Status:status; Role:select:Developer,Designer,Support; Interview date:date; Score:number; Source:select:Referral,Website,Fair',
      'BOARD TABLE',
      `
Candidate A | Done | Developer | -8 | 8 | Referral
Candidate B | Done | Designer | -6 | 6 | Website
Candidate C | In progress | Developer | 1 | 7 | Fair
Candidate D | In progress | Support | 2 | 8 | Website
Candidate E | Not started | Developer | 5 || Website
Candidate F | Not started | Designer | 6 || Referral
Candidate G | Not started | Support | 9 || Fair
Candidate H | Not started | Developer | 11 || Referral
`,
    ),
  },
  {
    key: 'employee-onboarding',
    name: 'New Hire Onboarding Guide',
    description:
      'Welcome note, first day, first month goals, contacts and check-in questions.',
    icon: '🤝',
    categorySlug: 'human-resources',
    database: null,
    blocks: page(`
! Share this page before the first day and assign a buddy.
## Welcome
We are glad you are here. The first month is for learning how we work, so questions are expected.
## First day
[] Meet your buddy
[] Set up accounts
[] Read the team agreement
## First month
| Week | Goal
| 1 | Understand the product
| 2 | Finish a small task
| 3 | Present what you learned
| 4 | Own one piece of work
## Who to ask
| Topic | Person
| Tools | Buddy
| Leave and pay | People team
| Priorities | Manager
## How we work
- Write decisions down
- Ask after 30 minutes stuck
## Check-in questions
1. What is clearer than expected?
1. What is still confusing?
1. What would help next week?
+ Useful habits
  Keep a note of terms you did not know.
`),
  },
];
