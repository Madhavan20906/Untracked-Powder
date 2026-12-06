<div align="center">

# Untracked Powder

**Fresh snow. One run. Find the line nobody took.**

**▶ Play:** [r/untrackedpowder_dev](https://www.reddit.com/r/untrackedpowder_dev/). Today's mountain is the **pinned post**.

**App:** [developers.reddit.com/apps/untrackedpowder](https://developers.reddit.com/apps/untrackedpowder) · **Code:** [github.com/Madhavan20906/Untracked-Powder](https://github.com/Madhavan20906/Untracked-Powder)

</div>

A daily ski-line puzzle that lives in a Reddit post. Every day at 00:00 UTC new snow falls on a brand-new mountain. You plan one line from the summit gates to the lodge, drop in, and get graded. The twist: **every redditor who rides before you leaves tracks in the snow, and tracked snow is worth less.** The best line is different at 9 am than at 9 pm, and the subreddit's choices are the puzzle.

![Four screens of one day's run: today's mountain in the feed with every rider's grooves, planning a line with legal-move rings and a jump hint, the skier dropping in, and the result card showing a Perfect Line of 100 with a Clean line badge](https://raw.githubusercontent.com/Madhavan20906/Untracked-Powder/master/docs/screens.png)

<div align="center">
<sub>Screens from v0.0.19 in the local design preview, where the other riders are simulated. On Reddit every groove is a real player.</sub>
</div>

---

## Try it in 60 seconds

1. Open the pinned post and tap **Drop in**.
2. Tap a gate, then step down with **↙ ↓ ↘** (or drag, or use the arrow keys). Rings show your legal next moves.
3. Fill every row and hit **Drop in**. Watch the run, then read your **Line IQ**.
4. **Share to comments** posts a spoiler-free card. Your grooves stay on the mountain for everyone after you.

No tutorial screen: the first run teaches itself with contextual hints (*Go straight 2 cells to jump*, *Dead end. Undo 2 steps to find a way down*), and **?** opens a five-card guide any time.

## How to play

- **Draw your line.** One cell per row: straight, or one column across. Trees can box you in, and that's the puzzle: when you hit a dead end the game tells you exactly how many steps to undo. Every mountain is solver-checked to have several genuinely different good lines.
- **Read the snow.** Fresh snow sparkles and scores full. Soft, chopped and tracked-out snow score less. Powder stashes are deep.
- **Carve or fly.** Back-to-back S-turns build a carve combo up to ×3.5. Two straight cells give you the speed to jump a cliff band.
- **Rewinds count.** Undo is always there, but every erased step is counted and shown. No points appear while you plan, so you can't probe for the answer. A no-undo run earns a **Clean line** badge.
- **Drop in.** One scored run a day. Then practice as much as you like.

## Line IQ: fair at 00:01 and at 23:59

Raw points depend on when you ride (first chair gets more fresh snow), so they never decide rank. Instead the server **re-solves the mountain at the moment you drop in** and grades you against the best line still open:

`Line IQ = floor(100 × your score ÷ best possible score on the snow as you found it)`

100 is a **Perfect Line**. The result card can overlay the best line you could have had. The leaderboard ranks by Line IQ alone; equal IQ shares a rank, and the first rider to reach the day's top IQ is the **Line of the Day**.

<details>
<summary><b>Exact scoring</b></summary>

Per ridden cell: `10 × depth × freshness × (1 + 0.5 × carveChain)`. Snow depth is 1–2; stashes are 8.

| Tier | Tracks on the cell before you dropped in (R = riders so far) | Freshness | Looks like |
|---|---|---|---|
| Fresh | 0 | 1.0 | sparkles |
| Soft | ≤ max(1, 8% of R) | 0.6 | faint grooves |
| Chopped | ≤ max(3, 25% of R) | 0.3 | crosshatch |
| Tracked out | more | 0.1 | corduroy |

- **Carves:** each direction change in a row adds +50%, capped at ×3.5.
- **Jumps:** enter a cliff band straight with 2 straight steps of speed and land straight for `150 × freshness of the landing`.
- **Fresh cuts:** cells nobody had ridden yet today.
- Today's scores and other riders' exact lines unlock after your run; the grooves on the snow are always public.

</details>

## A different mountain every day

![Four daily conditions: Bluebird at golden hour, a Storm Day with an hourly refill countdown, Bluebird at night, and Saturday's larger Big Mountain](https://raw.githubusercontent.com/Madhavan20906/Untracked-Powder/master/docs/conditions.png)

| Day (UTC) | Condition |
|---|---|
| Mon, Wed, Fri, Sun | **Bluebird**: a 9×16 mountain. The sky rotates through midday, golden hour, dusk and a starry night (art only, the same for everyone) |
| Tue, Thu | **Storm Day**: snow keeps falling. Every hour all tracks fade to 60% and the mountain partly refills, so late riders get a second shot at fresh lines |
| Sat | **Big Mountain**: 9×20 with two cliff bands, more stashes and alpenglow |

Every mountain comes from a seeded generator and is checked by the solver before it ships. It must have a best line with at least 3 carves and a stash, three real alternatives each within 85% of the best (so tracking out line #1 matters), a competitive jump line, at least 4 open gates and no trivial straight run. 365 consecutive days pass this check in the test suite.

## Built for a subreddit

The mountain is a shared artifact. That's what makes Untracked Powder a Reddit game rather than a game that happens to be on Reddit:

- **The crowd changes the puzzle.** The obvious line gets tracked out within the hour, and later riders have to read the snow and find what's left.
- **A living heatmap.** Every rider's grooves stay on the snow and new runs draw in live, so by evening the post shows the whole community's line choices, right in the feed card.
- **u/winner's Drop.** Yesterday's Line of the Day names today's main cliff on a trail sign, and is kept for good in the **Hall of Fame** (the past mountains archive).
- **Spoiler-free share comments.** One emoji per row shows the quality of your line, not the route:
  > **u/you** rode Untracked Powder #12 · Pilgrim Bowl
  >
  > Line IQ 100 · 206 pts · 0 fresh cuts · clean line
  >
  > ✨❄️❄️🌫️🌫️🟫🪂🌫️❄️✨❄️❄️🌫️❄️✨❄️🏁 <sub>(example)</sub>
- **Patrol Report.** A daily comment on the new post sums up yesterday: riders, Line of the Day, Perfect Lines.
- **Patrol flair.** Your rank and live streak show as user flair (*❄ Patroller · 3-day streak*). Mods can turn it off.
- **Daily post flair** with the condition and sky, so the feed reads like a trail report.
- **Snoovatars** on the rider marker and on every leaderboard tab.
- **Join the patrol** subscribe prompt after your run.

## Why you come back tomorrow

- **One run a day** on a brand-new mountain, plus the **next condition** shown on every result (*Next: Storm Day*).
- **Streaks and a 7-day chain** on the result card, and the feed card nudges you: *Ride today to keep your 3-day streak alive.*
- **Three boards:** Today, This week (each run adds its Line IQ, so a missed day costs points), and Streaks.
- **Since your run:** reopen the post to see how many rode after you and how many of your fresh cuts are still untouched.
- **Patrol ranks:** Rookie → Patroller → Guide → Powder Hound → Legend, earned by days ridden, fresh cuts and Perfect Lines, with the next goal spelled out (*Guide: 9 more fresh cuts*).
- **You're improving:** this week's average Line IQ against last week's (*AVG 89 ▲20*).
- **Practice:** after your scored run, try other lines on today's snow or any past mountain. Unranked, and leaves no tracks.

## For moderators

Install the app and it posts and pins today's mountain on its own. After that a new post appears at 00:00 UTC every day, and Storm Days refill hourly, all through the Devvit scheduler. The subreddit menu has:

- **Untracked Powder: post today's mountain**: safe to repeat; it never makes a duplicate.
- **Untracked Powder: health check**: checks the pin, post and user flair, Patrol Report, avatars and share comments, and writes the results to the app logs.
- Setting **Award patrol flair**: on by default.

## Accessibility and polish

- Fits the viewport from a 390 px phone to a desktop with a side panel. No scrolling during play.
- Full keyboard play: **← ↓ →** to step, **Backspace** to undo, **Enter** to drop in, **Space** to skip the ride.
- Every control has a label, focus is always visible, and `prefers-reduced-motion` is respected.
- Sound is synthesised in WebAudio and **off by default**.
- All art (terrain, pines, cliffs, lodge, skies, rider, particles) is drawn in code on Canvas2D. No stock assets.

## How it's built

- **Devvit Web**: a Hono server plus a React client, with Redis, realtime and the scheduler.
- **One deterministic rules module** (`src/shared`) shared by client and server. The feed card draws the mountain from post data before any API call, so it appears instantly. The server is authoritative: it re-scores every submitted line, and a per-day Redis lock scores simultaneous drops in order.
- **Exact DP solver** over `(row, col, lastMove, carveChain, speed, jumped)`, tested against brute force on 200 random grids.
- **Tests:** 35 tests cover the rules, solver, 365-day generator, encoding, planner dead ends, patrol progress and the server routes (ranks, ties, pre-ride score lock).

## Calibration

`npm run simulate` sends 300 simulated riders down 6 days: 30% solver-optimal, 40% noisy planners, 20% who follow the most-tracked line and 10% random. The constants above were tuned with it:

| Metric | Result | Target |
|---|---|---|
| Best line differs from rider 1's best, by rider 50 | 91% of cells | ≥30% |
| Median Line IQ: random / follower / noisy planner / optimal | 49 / 54 / 89 / 100 | random < 50, optimal 100 |
| Rideable cells still fresh or soft at rider 300 | 16% | ≥15% |

Raw curve: [`docs/calibration.csv`](docs/calibration.csv) · summary: [`docs/calibration.txt`](docs/calibration.txt). The first draft let random lines score about 70 IQ, so carve, stash, air and freshness values were sharpened until skill clearly shows.

## Running locally

```bash
npm install
npm test              # rules, solver vs brute force, 365-day generator, server routes
npm run simulate      # crowd calibration
npm run preview       # local design preview with a mocked API (dev only)
npm run dev           # devvit playtest on your test subreddit
npm run deploy        # types + lint + tests + build + devvit upload
```

## Credits

Made by u/Madhavan20906 for Reddit's Game of the Day Hackathon 2026. Fonts: Big Shoulders Display, Barlow and Barlow Condensed (SIL Open Font License), bundled via Fontsource. All art and sound are generated in code. MIT licensed.
