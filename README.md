# Untracked Powder

**Fresh snow. One run. Find the line nobody took.**

**Play it:** [r/untrackedpowder_dev](https://www.reddit.com/r/untrackedpowder_dev/) (today's mountain is the pinned post) · App: [developers.reddit.com/apps/untrackedpowder](https://developers.reddit.com/apps/untrackedpowder)

A daily powder-line puzzle for Reddit, built on Devvit Web. Every day at 00:00 UTC fresh snow falls on a new mountain. You get one run: draw your line from the summit gates to the lodge. Every redditor who rides before you leaves tracks, and tracked snow is worth less, so the best line keeps moving all day.

<p>
  <img src="https://raw.githubusercontent.com/Madhavan20906/Untracked-Powder/master/docs/preview-inline.png" alt="Untracked Powder feed card: today's mountain with every rider's grooves" width="300">
  <img src="https://raw.githubusercontent.com/Madhavan20906/Untracked-Powder/master/docs/preview-ride.png" alt="Mid-ride: landing a cliff jump" width="220">
  <img src="https://raw.githubusercontent.com/Madhavan20906/Untracked-Powder/master/docs/preview-result.png" alt="Result card with Line IQ and the best-line ghost" width="220">
</p>

## How to play

- **Draw your line.** Drag from a gate down to the lodge. One cell per row: straight, or one column across. Rings show your legal next moves. Read ahead: trees can box you into a dead end, and the game tells you how many steps to undo. Every mountain is generated with several genuinely different lines to the lodge.
- **Read the snow.** Fresh snow scores full. Soft, chopped and tracked-out snow score less. Powder stashes are deep.
- **Carve or fly.** Back-to-back S-turns build a carve combo. Two straight cells give you the speed to jump a cliff.
- **Rewinds count.** Undo is always there, but every step you erase is counted. No points are shown while you plan: read the mountain, and a no-undo run earns a **Clean line** badge on your result and your shared comment.
- **Drop in.** Watch your run, then see your **Line IQ**.

## Scoring

Per ridden cell: `10 × depth × freshness × (1 + 0.5 × carveChain)`. Snow depth is 1–2; stashes are 8.

| Tier | Tracks on the cell before you dropped in (R = riders so far) | Freshness | Texture |
|---|---|---|---|
| Fresh | 0 | 1.0 | sparkles |
| Soft | ≤ max(1, 8% of R) | 0.6 | faint grooves |
| Chopped | ≤ max(3, 25% of R) | 0.3 | crosshatch |
| Tracked out | more | 0.1 | corduroy |

- **Carves:** each direction change in a row adds +50%, capped at ×3.5.
- **Jumps:** enter a cliff band straight with 2 straight steps of speed and land straight to earn `150 × freshness of the landing`.
- **Line IQ** is `floor(100 × your score ÷ best score possible on the snow as it was when you dropped in)`. The server re-solves the mountain at your drop time, so riding at 00:01 or 23:59 is equally fair. 100 is a Perfect Line, and the result screen can show you the line you could have had.
- **Fresh cuts** are cells nobody had ridden yet today.
- **Leaderboard:** ranked by Line IQ alone; equal IQ shares a rank (raw points depend on when you rode, so they never decide rank). Today's scores and other riders' lines unlock after your run; the grooves on the snow are always public.
- **Line of the Day:** the first rider to reach the day's top Line IQ. It names the next day's cliff and stays in the Hall of Fame.

## Daily conditions

| Day (UTC) | Condition |
|---|---|
| Mon, Wed, Fri, Sun | **Bluebird**: standard 9×16 mountain. The light changes daily: midday, golden hour, dusk, or a starry night with aurora (art only, the same sky for everyone) |
| Tue, Thu | **Storm Day**: snow keeps falling; every hour all tracks decay to 60% and the mountain partly refills |
| Sat | **Big Mountain**: 9×20, two cliff bands, more stashes, alpenglow |

## Why you come back every day

- **One run a day** on a brand-new mountain.
- **Streak + 7-day chain** on every result, and a feed-card nudge: *Ride today to keep your 6-day streak alive.*
- **Weekly standings:** each run adds its Line IQ to the week, so a missed day costs points.
- **Since your run:** reopen the post to see how many rode after you and how many of your fresh cuts are still untouched.
- **Tomorrow teaser:** the next day's condition (Bluebird / Storm Day / Big Mountain) is always shown.
- **Patrol ranks:** Rookie → Patroller → Guide → Powder Hound → Legend, earned by days ridden, fresh cuts and Perfect Lines; shown on the result card and as Reddit flair.
- **You're getting better:** the result card compares this week's average Line IQ to last week's.
- **Hall of Fame:** every mountain permanently keeps its Line of the Day, in the archive and on the closed post.
- **Practice:** after your one scored run, keep trying lines on today's snow, or any past mountain. Unranked, and no tracks left behind.

## Community features

- **The mountain is a shared artifact.** Every rider's grooves stay on the snow. By evening the post is a heatmap of the subreddit's line choices, and new runs draw in live.
- **The crowd changes the puzzle.** The obvious line gets tracked out within the hour.
- **u/winner's Drop.** Yesterday's Line of the Day names today's main cliff on a trail sign.
- **Patrol Report.** One daily comment on the new post summarises yesterday.
- **Spoiler-free share cards.** One emoji per row shows the quality of your line, not the route.
- **Patrol flair** (rank + live streak; mods can switch it off), **snoovatar badges**, and a **Join the patrol** subscribe prompt after your run.

## Tech

- **Devvit Web**: a Hono server plus React client, with Redis, realtime and the scheduler.
- **One deterministic rules module** (`src/shared`) shared by client and server. The client draws the mountain from `postData` (day + generator attempt) before any API call. The server is authoritative and re-scores every submitted line.
- **Exact DP solver** over `(row, col, lastMove, carveChain, speed, jumped)`. It is tested against brute force on 200 random grids.
- **Solver-validated generator.** Every mountain must have a best line with ≥3 carves and a stash, three real alternative lines each ≥85% of best (so tracking out line #1 matters), a competitive jump line, at least 4 open gates, and no trivial straight run. 365 consecutive days validate in tests.
- **Custom Canvas2D renderer.** The terrain, pines, cliffs, lodge, tracks heatmap, ride cinematic and particles are all drawn in code. Sound is WebAudio-synthesised and muted by default. Fonts are bundled.

## Calibration

`npm run simulate` runs 6 days × 300 simulated riders with a mix of strategies: 30% solver-optimal, 40% noisy planners, 20% follow the most-tracked line, 10% random. It was used to tune the constants above:

| Metric | Result | Target |
|---|---|---|
| Best line differs from rider 1's best, by rider 50 | 91% of cells | ≥30% |
| Median Line IQ: random / follower / noisy planner / optimal | 49 / 54 / 89 / 100 | random < 50, optimal 100 |
| Rideable cells still fresh-or-soft at rider 300 | 16% | ≥15% |

Raw curve: [`docs/calibration.csv`](docs/calibration.csv), summary: [`docs/calibration.txt`](docs/calibration.txt). The scoring constants (carve +50%, stash depth 8, air 150, harsher freshness tiers) were changed from the first draft because random lines scored about 70 IQ under it.

## Running locally

```bash
npm install
npm test              # rules, solver vs brute force, 365-day generator, encoding
npm run gen:report    # generator distribution over a year
npm run simulate      # crowd calibration
npm run preview       # local design preview with a mocked API (dev only)
npm run login         # devvit login
npm run dev           # devvit playtest on your test subreddit
npm run deploy        # types + lint + tests + build + devvit upload
```

## Credits

Fonts: Big Shoulders Display, Barlow and Barlow Condensed (SIL Open Font License), bundled via Fontsource. All art and sound are generated in code.
