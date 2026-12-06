# Untracked Powder

**Fresh snow. One run. Find the line nobody took.**

Untracked Powder is a daily puzzle game that runs inside Reddit posts, built on Reddit's Developer Platform (Devvit Web). Every day at **00:00 UTC** fresh snow falls on a brand-new mountain. You get **one run** to draw your line from the summit gates down to the lodge. The twist: **every redditor who rides before you leaves tracks, and tracked snow is worth less.** The best line on the mountain keeps moving all day, and the whole subreddit shapes the puzzle together.

| | |
|---|---|
| **Play** | [r/untrackedpowder_dev](https://www.reddit.com/r/untrackedpowder_dev/). Today's mountain is the **pinned post**; a new one is posted every day. |
| **App** | [developers.reddit.com/apps/untrackedpowder](https://developers.reddit.com/apps/untrackedpowder) |
| **Code** | [github.com/Madhavan20906/Untracked-Powder](https://github.com/Madhavan20906/Untracked-Powder) |
| **Built with** | Devvit Web 0.15.6 · TypeScript · React 19 · Hono · Redis · Canvas2D · Vitest |
| **License** | [MIT](LICENSE) |

<p align="center">
  <img src="docs/preview-inline.png" alt="Feed card: Granite Headwall, #12 · Mon, Dec 7 · Bluebird · Golden hour, with every rider's grooves on the snow and a Drop in button" width="260">
  <img src="docs/preview-plan.png" alt="Planning a line: an orange line carving down from a gate, rings showing the three legal next cells, HUD with rewinds, fresh %, carve multiplier and speed" width="260">
  <img src="docs/preview-result.png" alt="Result card: Line IQ 97 Pro line, 15 of your cells were already tracked when you dropped in, 4-day streak, score, rank, Share to comments, Join the Patrol" width="260">
</p>

---

## Contents

1. [How to play](#how-to-play)
2. [Rules of the mountain](#rules-of-the-mountain)
3. [Scoring](#scoring)
4. [Line IQ and the best line](#line-iq-and-the-best-line)
5. [Leaderboards and ranks](#leaderboards-and-ranks)
6. [Fairness: every rule that keeps it fair](#fairness-every-rule-that-keeps-it-fair)
7. [Daily content: conditions, skies and the weekly rhythm](#daily-content-conditions-skies-and-the-weekly-rhythm)
8. [Why players come back](#why-players-come-back)
9. [Built for Reddit: native features](#built-for-reddit-native-features)
10. [Accessibility and polish](#accessibility-and-polish)
11. [Architecture](#architecture)
12. [Testing and calibration](#testing-and-calibration)
13. [Running it yourself](#running-it-yourself)
14. [Known platform limits](#known-platform-limits)
15. [Credits and license](#credits-and-license)

---

## How to play

1. **Open today's pinned post.** The feed card shows the game name, the day number and date, today's conditions, the mountain's name, how many people have ridden, how much snow is still fresh, and your streak. Tap **Drop in**.
2. **First time only:** a one-screen intro explains the game in three illustrated steps and shows a key to the snow colours. Tap **Got it**. After that, short hints appear only when they're relevant (pick a gate, avoid tracked snow, build a carve combo, jump the cliff, and "Dead end, undo N steps" when you're stuck).
3. **Draw your line.** Drag from one of the summit gates down toward the lodge. Each row you move down one cell: straight, or one column left or right. Rings show your legal next cells.
   - On desktop you can also use the keyboard: **← ↓ →** to ride, **Backspace** to undo, **Enter** to drop in.
   - **Undo** steps back one cell; **Clear** starts over. Both are always available, but every erased step is counted as a **rewind**.
4. **Read the snow.** Bright, sparkly snow is fresh and scores the most. Snow with faint grooves, crosshatch or corduroy has been ridden and scores less. Glowing powder stashes are deep and score a lot.
5. **Drop in.** When your line reaches the lodge, press **Drop in** and watch your rider take it, including any cliff jumps.
6. **See your result.** The result card shows your **Line IQ** (your score as a percentage of the best line possible on the snow you found), your points, fresh %, fresh cuts, rank, streak and patrol rank. It also explains how many of your cells were already tracked when you dropped in. Toggle **"The best line still open when you dropped in"** to see the line you could have had.
7. **What next.** **Share to comments** posts a spoiler-free summary of your run in the post's comments. **Join the Patrol** subscribes you to the community. **Leaderboard** shows today's, this week's and the streak standings. **Practice** lets you keep trying lines without affecting anything.

You get **one ranked run per mountain**. Come back tomorrow for fresh snow.

---

## Rules of the mountain

The mountain is a grid: **9 columns × 16 rows** (20 rows on Big Mountain days). Every cell is one of:

| Cell | What it does |
|---|---|
| **Snow** (depth 1 or 2) | Rideable. Deeper snow scores more. |
| **Powder stash** (depth 8) | Rideable and very deep: a big score if it's still fresh. |
| **Tree** | Blocked. |
| **Rock** | Blocked. |
| **Cliff band** | A row of cliff you can only cross by **jumping** (see below). |

**Movement rules** (checked identically by the client and the server):

- You start on any open gate in the top row.
- Each step goes down exactly one row, to the same column or one column left or right.
- You can't enter a tree or a rock, or leave the grid.
- **No corner cutting:** a diagonal step is illegal if both the cell beside you and the cell below you are blocked.
- **Cliffs:** you can only enter a cliff cell going **straight**, with at least **2 straight steps of speed** behind you. On the cliff you're in the air: the next step must also be straight (you land straight down).
- A line is complete when it reaches the bottom row (the lodge).

**Dead ends are part of the puzzle.** Trees can box you in. The game doesn't stop you making a doomed move; it tells you when you're stuck and how many steps to undo to find a way down. Every mountain is generated and checked to have several genuinely different complete lines.

---

## Scoring

Every rideable cell you pass through scores:

```
points = 10 × depth × freshness × (1 + 0.5 × carve chain)
```

**Depth** is 1 or 2 for snow and 8 for a powder stash.

**Freshness** depends on how many riders crossed that cell **before you dropped in**, relative to how many people have ridden today (R):

| Tier | Tracks on the cell before you | Freshness | How it looks |
|---|---|---|---|
| **Fresh** | 0 | ×1.0 | sparkles |
| **Soft** | up to max(1, 8% of R) | ×0.6 | faint grooves |
| **Chopped** | up to max(3, 25% of R) | ×0.3 | crosshatch |
| **Tracked out** | more than that | ×0.1 | corduroy |

So the first rider on a cell keeps full value, and the very next rider on that cell gets ×0.6 of it. As more people ride, the thresholds scale with the crowd, so a popular mountain doesn't become completely tracked out.

**Carves:** each time you reverse direction on consecutive steps (left then right, or right then left), your carve chain grows by one, adding **+50%** per step up to a maximum of **×3.5** (chain 5). Going straight, or stepping the same direction twice, resets the chain.

**Jumps:** a legal cliff jump scores an **air bonus of 150 × freshness of your landing cell**, on top of the landing cell's own points. The cliff cell itself scores nothing (you're in the air).

**Fresh cuts** count the cells you rode that nobody had ridden yet today. **Fresh %** is the share of your ridden cells that were fresh.

All scoring uses integer arithmetic, so the client, the server and the solver always agree to the exact point.

---

## Line IQ and the best line

**Line IQ = floor(100 × your score ÷ the best score possible on the mountain as it was when you dropped in).**

- The **best line** isn't a line any player rode, and it isn't the best line of the untouched morning mountain. It's the single highest-scoring legal line on the snow exactly as it was at **your** drop: everyone who rode before you counts, nobody after you does.
- The server computes it for **every ranked run** with an exact solver (dynamic programming over row, column, last move, carve chain, speed and jump state). It checks every legal route, so the best line is truly the best, not a heuristic.
- **100 = Perfect line.** 90+ is a Pro line, 75+ Strong, 50+ Solid, and below that "Made it down".
- The result card can show you that best line as a ghost: *"The best line still open when you dropped in."*

**Example:**

| Rider | Snow they find | Best line possible | They ride | Line IQ |
|---|---|---|---|---|
| 1st | untouched | line A, 500 pts | line A | 500 / 500 = **100** |
| 2nd | line A now tracked | line B, 460 pts | line B | 460 / 460 = **100** |
| 3rd | A and B tracked | line C, 420 pts | copies line A, 300 pts | 300 / 420 = **71** |

Riding later lowers the **points** available, never your chance at **100**.

---

## Leaderboards and ranks

| Board | Ranked by | Notes |
|---|---|---|
| **Today** | Line IQ | Equal IQ shares a rank (100, 100, 97 → #1, #1, #3). Points are shown but never decide rank. |
| **This week** | Sum of your daily Line IQs (Monday to Sunday, UTC) | Every day you ride adds up; a missed day costs points. Equal totals share a rank. |
| **Streaks** | Consecutive days ridden | Only live streaks of 2+ days are listed. Equal streaks share a rank. |

- **Display order among ties:** players with the same Line IQ are listed earliest rider first. Drop time is recorded to a tenth of a second.
- **Line of the Day:** the top entry on the day's board, which is **the earliest rider to reach the day's highest Line IQ**. Their name goes on the next day's main cliff as a trail sign ("u/name's Drop"), in the next day's Patrol Report and permanently in the Hall of Fame.
- **Patrol ranks** (shown on the result card and as Reddit flair):

| Rank | Runs | Fresh cuts (total) | Perfect lines |
|---|---|---|---|
| Rookie | 0 | 0 | 0 |
| Patroller | 3 | 15 | 0 |
| Guide | 7 | 40 | 0 |
| Powder Hound | 14 | 100 | 0 |
| Legend | 30 | 250 | 1 |

The result card tells you exactly what's left for the next rank (e.g. "Guide: 9 more fresh cuts").

---

## Fairness: every rule that keeps it fair

A shared daily puzzle where people play at different times can easily feel unfair. These are the rules that prevent it, and each one is enforced on the server.

### Everyone gets the same mountain
- Each day's mountain is generated **deterministically from the date**. The post stores only the date and the generator attempt, and every client rebuilds the identical mountain from them.
- Before posting, every mountain must pass the generator's validation (see [the generator](#the-generator-guaranteed-solvable-mountains)). It always has a complete line, several genuinely different good lines, a real jump option and enough open gates.

### You're graded against your own snow, not anyone else's
- Line IQ compares you with **the best line possible on the snow as it was at your drop**. Riding at 00:01 or 23:59 is equally fair.
- The best line is **recomputed for every ranked run**, from the current tracks and rider count, by an exact solver.
- **Simultaneous drops are scored in order.** Each run's snapshot, scoring, claim and track-writing happen under a per-day lock, so two riders dropping at the same instant are scored one after the other, and the second meets the first rider's tracks. (Tested with two concurrent requests.)

### One ranked run, scored by the server
- **One ranked run per player per mountain.** The claim is atomic, so double-tapping or racing two tabs can't create a second run.
- **The client sends only the columns of your line.** The server checks the line is complete and legal (gates, trees, corners, cliffs), then re-scores it with the same rules module. A modified client can't submit a fake score.
- **Only today's mountain is rankable.** Older posts open in practice mode, and the server refuses ranked runs on them ("This mountain is closed").

### Ranking that can't be gamed by timing
- **Rank uses Line IQ only.** Raw points depend on when you rode (early riders find more fresh snow), so points never decide rank.
- **Equal Line IQ shares a rank.** Two players who both play perfectly on different snow are both #1.
- **Earliest-first** applies only to the display order among ties and to Line of the Day, which rewards the first person to find the day's best.

### No peeking at answers
- **Before you ride today, no score is paired with any line.** You can see the grooves on the snow (that's the game: the crowd changes the mountain), but not who scored what. Today's leaderboard, everyone's Line IQs and their lines unlock after your run. This applies to every response a player can reach before riding, and to the live updates.
- **No practice on today's mountain before your ranked run.** Practice on today's snow unlocks after you've ridden; before that you can practise on any past mountain.

### Copying doesn't pay
- Following a groove means riding **tracked** snow, which is worth less. For a later rider, the old best line usually isn't the best any more, so copying it usually scores under 100.
- If a copied line really is still the best for the snow you face, you played correctly and get 100. That's the same as two people solving the same puzzle.

### Honest extras that can't change your rank
- **Rewinds** (erased steps) are counted and shown on your result and your share comment ("clean line" or "3 rewinds"), but they **never affect score or rank**.
- **Storm Day refills apply to everyone at once:** every hour all tracks decay to 60%, the same for everyone who rides after.
- **Rate limits** stop spam: one share per run, and the share and subscribe buttons are throttled.

### Equally good lines can earn different points
Two routes can both be "best" for their own snow while earning different points, because they cross different snow at different times. That's expected, and it's exactly why rank uses Line IQ, not points.

---

## Daily content: conditions, skies and the weekly rhythm

A new mountain is posted at **00:00 UTC every day** (5:30am in India, 4pm in California the previous day), pinned to the top of the subreddit, with yesterday's post unpinned. It keeps coming every day for as long as the app is installed, with no end date: mountains are generated from the date, not taken from a fixed list.

| Day (UTC) | Condition | What changes |
|---|---|---|
| Mon, Wed, Fri, Sun | **Bluebird** | Standard 9×16 mountain. The light changes daily: **midday, golden hour, dusk, or a starry night with aurora**. The sky is chosen from the date, so it's the same for everyone, and it's art only: it never affects the snow or scoring. |
| Tue, Thu | **Storm Day** | Snow keeps falling: **every hour, all tracks on the mountain decay to 60%**, so tracked snow partly refills and late riders find fresh powder too. A "Refill in …" chip counts down to the next refill. |
| Sat | **Big Mountain** | Taller 9×20 mountain with **two cliff bands** and more stashes. |

The day label reads like **"#12 · Mon, Dec 7 · Bluebird · Golden hour"** on the feed card and in the game. Each post also gets matching **post flair** ("Bluebird · Dusk", "Storm Day", "Big Mountain"). Tomorrow's condition is always teased ("Next: Storm Day").

---

## Why players come back

- **One run a day** on a brand-new mountain: bite-sized and worth thinking about.
- **Streaks** on the feed card, the result card (with a 7-day chain), the Streaks board and your flair. The feed card nudges you: *"Ride today to keep your 3-day streak alive."*
- **Weekly standings:** each run adds its Line IQ to the week.
- **"Since you dropped":** reopen the post to see how many people rode after you and how many of your fresh cuts are still untouched.
- **Patrol ranks** from Rookie to Legend, with "what's left" for the next one.
- **Skill trend:** the result card compares this week's average Line IQ with last week's.
- **Hall of Fame:** every mountain permanently keeps its Line of the Day.
- **Past Mountains:** the last 30 mountains in an archive, each playable in practice mode.
- **Practice:** after your ranked run, keep trying lines on today's snow, or on any past mountain. Unranked, and it leaves no tracks.

---

## Built for Reddit: native features

| Reddit feature | How Untracked Powder uses it | Status on Reddit |
|---|---|---|
| **User flair** | After each ranked run your flair shows your patrol rank and live streak, e.g. **"❄ Patroller · 3-day streak"**. Moderators can switch it off in the app settings. | ✅ confirmed |
| **Post flair** | Every daily post gets coloured flair naming the day: "Bluebird · Dusk", "Storm Day", "Big Mountain". | ✅ confirmed |
| **Comments: share** | **Share to comments** posts your run in the day's thread **as you**: Line IQ, points, fresh cuts, rewinds, and one emoji per row (✨ fresh, ❄️ soft, 🌫️ chopped, 🟫 tracked, 🪂 air, 🏁 lodge). It shows how good your line was without giving away the route. | ✅ confirmed (posted as the player) |
| **Comments: Patrol Report** | Each new daily post gets a comment summarising yesterday: riders, Line of the Day, number of perfect lines, and the name of today's cliff. | ✅ confirmed |
| **Snoovatars** | Your Reddit avatar appears on all three leaderboard tabs and with your run. If Reddit's avatar lookup is empty, the app falls back to your profile's avatar or icon; players without one get their initial. | ✅ confirmed |
| **Streaks** | Feed card, result card, Streaks board and flair. | ✅ confirmed |
| **Pinned daily post** | The scheduler posts and pins each day's mountain and unpins yesterday's. | ✅ confirmed |
| **Live updates (realtime)** | New grooves draw onto the mountain as other people ride, a "u/name just dropped in" ticker appears once 3+ people have ridden, and open posts learn when a new day starts or a storm refills. | ✅ |
| **Community identity** | Yesterday's Line of the Day names today's cliff ("u/name's Drop"), and the whole mountain becomes a heatmap of the subreddit's line choices. | ✅ |
| **Subscribe prompt** | **Join the Patrol** on the result card. | ⚠️ See [Known platform limits](#known-platform-limits) |
| **Moderator tools** | Subreddit menu: **"Untracked Powder: post today's mountain"** (safe to repeat) and **"Untracked Powder: health check"**, which checks the pinned post, post and user flair, Patrol Report, avatars and share comments, and writes the results to the app logs. | ✅ |

---

## Accessibility and polish

- Responsive from a 390px phone to desktop. On wide screens a side panel shows "Today on the hill" (riders, the latest drops, Leaderboard and Past Mountains).
- Full keyboard play (← ↓ → Backspace Enter) with visible focus.
- **Reduced motion** respected: count-ups and animations are skipped when the system asks for less motion.
- Sound is synthesised in the browser and **muted by default**.
- All art is drawn in code (terrain, pines, cliffs, lodge, tracks, ride animation, particles), and fonts are bundled, so nothing loads from third-party servers.

---

## Architecture

### Overview

```mermaid
flowchart TB
  subgraph Reddit["Reddit"]
    Post["Daily post<br/>postData: dayId + attempt"]
    Sched["Scheduler<br/>00:00 UTC + hourly"]
    Menu["Moderator menu"]
  end
  subgraph Client["Client: React 19 + Canvas2D, inside the post"]
    Feed["Feed card<br/>inline.tsx"]
    Game["Game<br/>game.tsx"]
    Shared1["src/shared<br/>generator · rules · solver"]
  end
  subgraph Server["Server: Hono on Devvit Web"]
    API["/api routes"]
    Internal["/internal routes"]
    Shared2["src/shared<br/>the same modules"]
    Redis[("Redis")]
    RT(("Realtime"))
  end
  Post --> Feed
  Post --> Game
  Feed -->|"GET /api/init"| API
  Game -->|"POST /api/run, /share · GET /leaderboard"| API
  Game --> Shared1
  API --> Shared2
  API <--> Redis
  API --> RT
  RT -->|"new grooves, refills, new day"| Game
  Sched --> Internal
  Menu --> Internal
  Internal --> Redis
  Internal -->|"submit, pin, flair, Patrol Report"| Post
```

**One rules module, two places.** Everything about the game itself (the mountain generator, movement rules, scoring, the exact solver and line encoding) lives in `src/shared` and runs identically on the client and the server. The client uses it to draw the mountain instantly and to plan legal moves. The server uses the same code to validate and score every run, so they can never disagree.

### Repository layout

```
src/
  shared/            Deterministic game core, used by client AND server
    generator.ts     Builds and validates each day's mountain from (dayId, attempt)
    rules.ts         Movement rules, freshness tiers, scoring, Line IQ
    solver.ts        Exact DP solver: best line, best jump line, diverse alternatives
    daily.ts         UTC days, weekly ids, conditions, skies, day labels, names
    encoding.ts      Compact line encoding and validation of client input
    progress.ts      Patrol ranks and the weekly skill trend
    rng.ts           Seeded RNG (mulberry32 + hash32)
    api.ts           Request/response types, share card text, shared ranks
  server/
    index.ts         Hono app: /api and /internal
    routes/api.ts    Player endpoints
    routes/internal.ts  Scheduler, install trigger, moderator menu
    core/days.ts     Daily post creation, pinning, flair, Patrol Report, storm refills
    core/store.ts    Redis keys, leaderboard keys, locks, avatar lookup
    core/health.ts   Moderator health check
  client/
    inline.tsx       Feed card (the post as it appears in the feed)
    game.tsx         Full game: plan, ride, result, sheets
    render/          Canvas2D: terrain and skies, tracks heatmap, ride stage, layout
    ui/              Intro, leaderboard/help/archive sheets, wordmark, avatars
    lib/             API client, live day state (realtime), planner, audio, clock
    dev/             Local preview harness with a mocked API
tests/               Vitest: rules, solver vs brute force, generator, planner, API routes
scripts/             simulate.ts (crowd calibration), gen-report.ts (generator stats)
```

### The generator: guaranteed solvable mountains

For each date, the server tries generator attempts in order (seeded by the app salt, the date and the attempt number) and posts the **first one that passes validation**. A mountain passes only if:

- the best line on fresh snow has **at least 3 carves**, but isn't pure zig-zag (so the terrain asks for decisions);
- the best line visits **at least one powder stash**;
- the best line that includes a **jump** scores **at least 80%** of the overall best (jumping is a real option);
- **no straight line** down any column comes close (under 60% of the best);
- **at least 4 gates** lead to a complete line;
- there are **3 genuinely different alternative lines**, each at least **85%** of the best (so tracking out the top line actually moves the answer).

The winning attempt number is stored in the post, so every client rebuilds the same mountain without re-running validation. Tests check that 365 consecutive days all validate and are deterministic.

### The solver

`solve()` is an exact dynamic program over **(row, column, last move, carve chain, speed, jumped)**, scoring each cell with the current freshness of the snow. It returns the best line, the best jump line, and, for validation, diverse alternatives. It's tested against brute-force enumeration on 200 random grids with random tracks.

### A ranked run, step by step (`POST /api/run`)

1. Check the player is logged in and the post is **today's** mountain (otherwise "closed").
2. Validate the submitted columns: right length, integers in range, a complete legal line.
3. If the player already has a run today, return it (one ranked run per day).
4. Look up the player's avatar (context field → Reddit lookup → profile fallback, cached).
5. **Take the per-day run lock** (Redis `SET NX` with a 10-second expiry, retried for about 3 seconds). Inside it:
   - read the current tracks and rider count, and compute freshness tiers;
   - score the line, solve for the best line on that snow, and compute Line IQ;
   - **atomically claim** the run (`HSETNX`), so a second request can't win;
   - assign the rider number, add the line's cells to the track counts, write the leaderboard entry and the recent-lines feed.
6. Release the lock, then update stats (streak, runs, perfects, fresh cuts), the streak and weekly boards, history and flair, and broadcast a live update (with no score in it).
7. Return the run with its shared rank.

### Data model (Redis)

| Key | Contents |
|---|---|
| `ft:day:{dayId}` | Day metadata: post id, attempt, day number, name, condition, sign name |
| `ft:day:{dayId}:tracks` | Track count per cell |
| `ft:day:{dayId}:riders` | Rider counter |
| `ft:day:{dayId}:runs` | One run record per player (line, score, IQ, best line, tiers, avatar, rewinds, share status) |
| `ft:day:{dayId}:lb` | Leaderboard sorted set: `IQ × 10⁶ +` tenths of a second left in the UTC day (rank by IQ, earliest first among ties) |
| `ft:day:{dayId}:recent` | Recent lines for the grooves and feed (last 300) |
| `ft:day:{dayId}:refill` | Last storm refill time |
| `ft:day:{dayId}:runlock` | The per-day scoring lock |
| `ft:week:{monday}` | Weekly Line IQ totals |
| `ft:streaks` | Streak leaderboard |
| `ft:user:{id}` / `ft:user:{id}:hist` | Player stats and per-day Line IQ history |
| `ft:avatar:{name}` | Cached avatar URL (30 days) or "none" (6 hours) |
| `ft:post:{postId}`, `ft:days`, `ft:today` | Post → day mapping and the archive index |
| `ft:rl:{id}:{action}` | Rate-limit markers |

### Endpoints

| Route | Purpose |
|---|---|
| `GET /api/init` | Everything a post needs: day, tracks, riders, recent lines (scores hidden before you ride), your stats, history, run and avatar |
| `POST /api/run` | Submit your one ranked line (see above) |
| `POST /api/share` | Post your share comment (as you, falling back to the app account if Reddit refuses) |
| `POST /api/subscribe` | Join the Patrol |
| `POST /api/onboarded` | Remember that you've seen the intro |
| `GET /api/leaderboard?kind=today\|week\|streaks` | Boards with shared ranks and avatars |
| `GET /api/archive` | The last 30 mountains |
| `GET /api/day/:dayId` | A past (or today's) mountain for practice |
| `POST /internal/scheduler/new-day` | 00:00 UTC: create, pin and flair the new post; Patrol Report; unpin yesterday |
| `POST /internal/scheduler/storm-tick` | Hourly: retry today's post if needed; storm refill on Storm Days |
| `POST /internal/triggers/install` | Create today's post when the app is installed |
| `POST /internal/menu/post-today`, `/internal/menu/health` | Moderator menu actions |

### Rendering

The client draws everything with Canvas2D: a painted mountain and sky (four bluebird skies, plus storm and big-mountain looks), the snow tiers with their textures, every rider's grooves as a heatmap, your planned line, the ride animation with cliff jumps, and particles. The feed card and the full game share the same renderer. Other riders' new grooves, storm refills and the start of a new day arrive live over realtime.

---

## Testing and calibration

`npm test` runs **35 tests** (Vitest):

- **Rules:** boundaries, trees, corner cuts, cliff speed and landing, carve chains, jumps, tracked cells, fresh cuts, Line IQ, freshness tiers.
- **Solver:** matches brute force on 200 random grids with random tracks; diverse alternatives are legal and different.
- **Generator:** 365 consecutive days validate and are deterministic; conditions by weekday; the daily sky.
- **Planner:** random riders over 120 days never get an unwinnable mountain.
- **API routes** (the real Hono routes on an in-memory Redis):
  - equal Line IQ shares a rank on the run result, daily and weekly boards;
  - streak board ranking;
  - nothing pairs a line with a score before you ride, and everything unlocks after;
  - tie-order precision across the whole day;
  - simultaneous drops scored in order;
  - the health check;
  - the avatar fallback and leaderboard avatars.
- **Progress:** patrol ranks, "what's left", the weekly trend, rewinds.

Every deploy runs the type check, lint, all tests and a fresh build before uploading (`npm run deploy`).

**Calibration.** `npm run simulate` sends 300 simulated riders down each of 6 days with a mix of strategies (30% solver-optimal, 40% noisy planners, 20% "follow the most-tracked line", 10% random). The scoring constants were tuned until:

| Metric | Result | Target |
|---|---|---|
| Best line differs from rider 1's best line, by rider 50 | 91% of cells | ≥ 30% |
| Median Line IQ: random / follower / noisy planner / optimal | 49 / 54 / 89 / 100 | random < 50, optimal 100 |
| Rideable cells still fresh or soft at rider 300 | 16% | ≥ 15% |

So the answer really does move as people ride, copying the crowd scores barely better than random, skill is clearly rewarded, and even the 300th rider still finds snow that's fresh or only lightly tracked. Raw data: [`docs/calibration.csv`](docs/calibration.csv), summary: [`docs/calibration.txt`](docs/calibration.txt).

---

## Running it yourself

Requirements: Node.js 24+ and a Reddit account. The Devvit CLI comes with the project's dependencies.

```bash
npm install
npm test              # all tests
npm run test:types    # type check
npm run lint          # ESLint
npm run preview       # local preview with a mocked API: http://localhost:5199/preview.html
npm run gen:report    # generator statistics over a year
npm run simulate      # crowd calibration
npm run login         # devvit login
npm run dev           # playtest on your own test subreddit
npm run deploy        # types + lint + tests + build + upload
npx devvit install <your_subreddit> untrackedpowder   # install or upgrade on a subreddit
```

The local preview accepts query parameters, e.g. `preview.html?view=game&riders=40&day=2026-12-09`, with `view=inline|game`, `ran=1` (after your run), `anon=1` (logged out) and `closed=1` (a past mountain).

---

## Known platform limits

- **Join the Patrol can't subscribe automatically yet.** Reddit only lets apps subscribe users after the app has passed Reddit's review. Until then the button opens the subreddit so the player can join with one tap.
- **Post titles can't be edited.** Posts created before the rename to "Untracked Powder" keep their old titles; every newer post carries the current name.
- **Avatars depend on Reddit.** Players without a Reddit avatar or profile picture are shown by their initial.

---

## Credits and license

- Game design, code, art and sound: **u/Madhavan20906**. All art and sound are generated in code.
- Fonts: Big Shoulders Display, Barlow and Barlow Condensed (SIL Open Font License), bundled via Fontsource.
- Built on Reddit's [Developer Platform](https://developers.reddit.com/) (Devvit Web).

Licensed under the [MIT License](LICENSE). Third-party notices (the Devvit template's BSD-3-Clause notice and the font licenses) are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
