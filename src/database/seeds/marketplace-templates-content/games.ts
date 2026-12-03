import type { MarketplaceTemplateDefinition } from './blocks';
import { database, page } from './compact';

export const ESPORTS_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'scrim-tracker',
    name: 'Scrim and Match Tracker',
    description:
      'Practice rules, review routine and a log of scrims with results and focus areas.',
    icon: '🏆',
    categorySlug: 'esports',
    blocks: page(`
! Log every scrim on the same day while the memory is fresh.
## Season goal
> Reach the regional playoffs with a stable five player lineup.
## Roster
| Player | Role | Backup role
| Kai | Captain, support | Flex
| Nova | Carry | Mid
| Rin | Mid | Carry
| Taro | Offlane | Support
| Juno | Jungle | Offlane
## Scrim rules
- Join voice ten minutes early
- One shot caller per game
- No blame during the match
## Review routine
1. Watch the first ten minutes
1. Pick three decisive moments
1. Write one team habit to change
## Weekly checklist
[] Two scrim blocks booked
[] One replay review done
[] Opponent notes updated
[] Rest day respected
+ Communication keywords
  - Reset: stop and regroup
  - Commit: everyone goes now
## Match log
Filter by result to see which habits appear in losses.
`),
    database: database(
      'Matches',
      'Opponent:title; Status:status; Date:date; Type:select:Scrim,League,Cup; Result:select:Win,Loss,Pending; Focus:text',
      'TABLE CALENDAR',
      `
Red Comets | Done | -10 | Scrim | Loss | Early vision
Blue Harbor | Done | -8 | Scrim | Win | Objective timing
North Gate | Done | -5 | League | Win | Draft order
Silver Foxes | Done | -2 | Scrim | Loss | Calls during fights
Iron Tide | In progress | 0 | Scrim | Pending | Lane swaps
Red Comets | Not started | 3 | League | Pending | Early vision
Cloud Nine Club | Not started | 7 | Cup | Pending | Ban list
Blue Harbor | Not started | 12 | League | Pending | Late game
`,
    ),
  },
  {
    key: 'player-development',
    name: 'Player Development Plan',
    description:
      'Strengths, weekly training schedule, drills, wellbeing and monthly review.',
    icon: '🎯',
    categorySlug: 'esports',
    database: null,
    blocks: page(`
! One page per player. Review it together once a month.
## Player profile
| Item | Value
| Role | Mid lane
| Strength | Map awareness
| Priority to improve | Trading under pressure
## Training week
| Day | Mechanics | Team | Review
| Monday | 45 min | Scrim | Notes
| Wednesday | 45 min | Scrim | Replay
| Friday | 30 min | Strategy | Goals
## Drills
1. Last hit practice, ten minutes
1. One matchup repeated five times
1. Narrate decisions aloud in one game
## Wellbeing
- Break every 90 minutes
- No ranked games after a losing streak of three
- Fixed sleep time before match day
## Monthly review
[] Compare replay notes with the priority
[] Agree one new target
[] Ask the player what the team should change
+ Coach notes
  - Calls earlier than last month
> Improve one decision at a time.
`),
  },
];

export const GAMING_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'game-backlog',
    name: 'Game Backlog',
    description:
      'Choose what to play next and record time, rating and progress for each game.',
    icon: '🎮',
    categorySlug: 'gaming',
    blocks: page(`
! Play at most two games at once so you finish them.
## Currently playing
- One long story game
- One short game for tired evenings
## How to pick the next game
1. Check the time you have this month
1. Prefer games you already own
1. Drop a game without guilt after five dull hours
## Monthly limits
| Item | Limit
| New purchases | 1
| Weeknight session | 90 minutes
## Habits
[] Update hours after each session
[] Write one line when you finish a game
[] Clear the wishlist every season
+ Why I stop a game
  - Repetitive objectives
  - No time for its length
---
> A backlog is a menu, not a debt.
## Library
Use the board to move games from queued to finished.
`),
    database: database(
      'Games',
      'Game:title; Status:status; Platform:select:PC,Console,Handheld; Genre:select:RPG,Puzzle,Action,Strategy; Hours:number; Rating:number',
      'BOARD TABLE',
      `
Lantern Valley | Done | PC | Puzzle | 8 | 9
Star Courier | Done | Handheld | Action | 14 | 7
The Glass Kingdom | In progress | Console | RPG | 22
Harbor Tactics | In progress | PC | Strategy | 6
Moss and Metal | Not started | Handheld | Puzzle | 0
Last Signal | Not started | PC | Action | 0
Ember Roads | Not started | Console | RPG | 0
Tiny Empires | Not started | PC | Strategy | 0
`,
    ),
  },
  {
    key: 'game-night',
    name: 'Community Game Night',
    description:
      'Plan a recurring game night: invitation, run of show, rules and follow-up.',
    icon: '🕹️',
    categorySlug: 'gaming',
    database: null,
    blocks: page(`
! Publish the invitation at least five days ahead.
## Event details
| Item | Value
| When | Friday 20:00
| Where | Community voice channel
| Game | Party racing
| Players | Up to 16
## Invitation
Join us this **Friday** for relaxed racing. New players are welcome and the first round is practice.
## Run of show
1. 20:00 welcome and setup help
1. 20:15 practice round
1. 20:30 three scored races
1. 21:15 free play and photos
## House rules
- Be kind to beginners
- No cheating tools
- Mute when you step away
## Host checklist
[] Lobby created and password shared
[] Backup host confirmed
[] Scoreboard ready
[] Thank-you message drafted
+ If too few people join
  Switch to a co-op game and keep the time slot.
## Follow-up
- Ask what to play next week
> Consistency builds a community more than prizes.
`),
  },
];
