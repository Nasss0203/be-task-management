import type { MarketplaceTemplateDefinition } from './blocks';
import { database, page } from './compact';

export const CONTENT_CREATION_TEMPLATES: MarketplaceTemplateDefinition[] = [
  {
    key: 'video-script',
    name: 'Video Script',
    description:
      'Hook, timed script, shot list, upload details and review for a short video.',
    icon: '🎬',
    categorySlug: 'content-creation',
    database: null,
    blocks: page(`
! Read the script aloud once before recording. If you stumble, rewrite the sentence.
## Video brief
| Item | Value
| Topic | Organise a study week
| Viewer | First year students
| Length | 4 minutes
| Promise | A plan you can copy today
## Hook (0:00)
> You do not need more hours. You need to know which hour is for what.
## Script
**Problem (0:20).** Deadlines arrive together because nobody wrote them in one place.
**Step one (0:50).** List every deadline for the next four weeks. Do it from the course page, not from memory.
**Step two (1:40).** Block two focus sessions a day. Name the task inside each block.
**Step three (2:40).** Keep one evening empty, so a bad day does not break the week.
**Close (3:30).** Show the finished week and ask viewers which block is hardest for them.
## Shot list
| Shot | Visual | Audio
| 1 | Face to camera | Hook
| 2 | Screen recording of the list | Step one
| 3 | Calendar close-up | Step two
| 4 | Face to camera | Close
## Upload details
+ Title options
  - How I plan a study week in 15 minutes
  - The study plan that survives a bad day
+ Description
  A three step weekly plan with a free example. Chapters: problem, list, blocks, buffer.
## Before publishing
[] Audio is clear without music
[] Captions checked
[] Thumbnail readable on a phone
[] Sources and music licences noted
`),
  },
  {
    key: 'podcast-production',
    name: 'Podcast Production Board',
    description:
      'Episode format, interview questions, production steps and an episode pipeline.',
    icon: '🎙️',
    categorySlug: 'content-creation',
    blocks: page(`
! Keep three episodes ahead of the publishing date.
## Show format
| Segment | Minutes
| Intro and guest | 3
| Main interview | 25
| Listener question | 5
| Takeaway and close | 2
## Interview questions
1. What problem were you trying to solve at the start?
1. Which decision would you change?
1. What should a beginner ignore?
## Production steps
[] Send guest the topic and recording tips
[] Record a one minute sound check
[] Edit for pauses, keep meaning intact
[] Get guest approval for quotes
[] Write show notes and chapters
## Show notes outline
- One sentence on why this episode matters
- Chapters with timestamps
- Links mentioned
## Guidelines
> Cut what repeats, not what disagrees.
+ If a guest cancels
  Publish a short solo episode answering listener questions.
## Episode pipeline
Move each episode through the board as it advances.
`),
    database: database(
      'Episodes',
      'Episode:title; Status:status; Guest:text; Record date:date; Minutes:number; Format:select:Interview,Solo,Panel',
      'BOARD TABLE',
      `
Starting a side project | Done | Minh Tran | -14 | 34 | Interview
Learning in public | Done | Linh Pham | -7 | 29 | Interview
Questions from listeners | In progress || -1 | 18 | Solo
First job in tech | In progress | An Le | 2 | 35 | Interview
Avoiding burnout | Not started | Ha Vo | 9 | 35 | Interview
Tools we stopped using | Not started || 16 | 20 | Solo
Mentorship panel | Not started | Three guests | 23 | 45 | Panel
Season recap | Not started || 30 | 15 | Solo
`,
    ),
  },
];
