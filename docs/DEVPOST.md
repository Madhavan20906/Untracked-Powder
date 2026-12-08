# Untracked Powder: Devpost write-up

**Tagline:** Fresh snow. One run. Find the line nobody took.

**Demo subreddit:** https://www.reddit.com/r/untrackedpowder_dev/ (play the pinned post)
**App listing:** https://developers.reddit.com/apps/untrackedpowder
**Code:** https://github.com/Madhavan20906/Untracked-Powder

## Inspiration
Powder days are the most communal-yet-competitive mornings there are. Everyone wants fresh snow, everyone can see where everyone else went, and the best line keeps moving as the mountain gets tracked out. We wanted a daily puzzle where the rest of Reddit *is* the puzzle.

## What it does
Every day at 00:00 UTC a new mountain is posted to the subreddit. You get one run: drag your line from the summit gates to the lodge, threading trees, chaining S-turns, jumping a cliff band and diving into powder stashes. Then you watch a short cinematic of your run.

The twist is that **every redditor who rode before you left tracks, and tracked snow is worth less.** The obvious line is tracked out within the hour, so the best line keeps moving all day. By evening the post is a heatmap of hundreds of grooves: the subreddit's collective line choice, visible right in the feed.

Dead ends are real: trees can box a careless line in, and the game tells you exactly how many steps to back up. Undo is free to use but every erased step is counted as a *rewind*, and no points are shown while you plan, so a **Clean line** (zero rewinds) means you read the mountain, not brute-forced it. Every mountain is generated and validated to have 4+ finishing gates and 3 genuinely different near-best lines.

## Why you come back tomorrow
- **One run a day.** The scarcity is the point; tomorrow is a new mountain.
- **A streak and a 7-day chain** on every result. The feed card warns you to "ride today to keep your 6-day streak alive".
- **Weekly standings.** Every run adds its Line IQ to the week, so a missed day costs points.
- **Since your run.** Reopen the post and see how many riders came after you and how many of your fresh cuts are still untouched.
- **Tomorrow is always teased.** Bluebird, Storm Day (hourly refills) or Big Mountain (20 rows, two cliffs) follow a weekly rhythm, and bluebird days rotate their light (midday, golden hour, dusk, starry night with aurora), so the mountain never looks the same two days running.
- **u/winner's Drop.** Yesterday's Line of the Day names today's main cliff on a trail sign. You can earn a landmark.
- **Patrol Report.** One daily comment recaps yesterday and seeds the discussion.
- **Patrol ranks.** Days ridden, fresh cuts and Perfect Lines move you from Rookie to Legend, and your rank becomes your subreddit flair.
- **Proof you're improving.** This week's average Line IQ vs last week's, on every result.
- **Hall of Fame.** Each mountain keeps its Line of the Day forever.

## Line IQ: fair at 00:01 or 23:59
Your raw score depends on when you ride, so you're graded on **Line IQ**: your score as a percentage of the best line that was *still possible when you dropped in*. The server runs an exact solver on the snow at your drop time, and the result card shows your score right above that **best possible score** (*Score 345 · Best possible 460*). Ride the best line and the two match: a Perfect Line, 100 IQ. Afterwards you can toggle a ghost of the line you could have had. The leaderboard ranks by Line IQ alone and equal IQ shares a rank, so an early rider's bigger raw score never outranks a late rider's equally good read. Today's scores unlock after your own run; the grooves stay public because they *are* the puzzle.

## How the crowd changes the puzzle
Freshness tiers scale with the day's rider count (fresh / soft ≤8% / chopped ≤25% / tracked out). The generator only ships mountains with at least three strong, genuinely different lines, so tracking out line #1 creates real alternatives instead of a dead end.

## How we built it
- **Devvit Web:** a Hono server with Redis, realtime, the scheduler and Reddit APIs; a React UI; a custom Canvas2D renderer. Every tree, cliff, cornice, lodge and groove is drawn in code.
- **Deterministic shared rules.** Client and server import the same rules, generator and solver. The feed card draws today's mountain from `postData` before any network call. The server is authoritative and re-scores every line.
- **Exact DP solver** over row × column × last move × carve chain × speed × jumped. It is verified against brute force on 200 random grids.
- **Solver-validated generator.** It is seeded per day and rejects mountains that are too easy, too straight or lack alternatives. 365 consecutive days validate in the test suite.
- **Calibration by simulation.** 6 days × 300 simulated riders using four strategies. Our first scoring let random lines reach ~70 IQ, so we retuned it until random lines scored 49, careful planners 89, and solver-optimal 100. By rider 50 the best line has moved 91% of its cells, and rider 300 still finds 16% fresh-or-soft snow.

## Challenges
- Making the crowd mechanic fun rather than punishing, which is why alternatives are validated and IQ is graded at drop time.
- Fitting a readable mountain on a phone and in the feed with no scrolling.
- Being honest at low traffic. There are no bots or fake scores. An untouched mountain is presented as pristine ("Be the first line on Reddit today"), and the first rider gets a First Chair badge.

## What's next
Seasons with a running mountain map, cross-subreddit mountains, community-voted conditions, and replays of the Line of the Day.

## Screenshots to attach
1. `docs/screens.png`: feed card, planning with legal-move rings and a hint, the ride, the result card (Perfect Line, Clean line)
2. `docs/conditions.png`: golden hour, Storm Day, night, Big Mountain
