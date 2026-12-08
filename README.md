<div align="center">

# Untracked Powder

**Fresh snow. One run. Find the line nobody took.**

</div>

Untracked Powder is a daily ski-line puzzle built for Reddit with Devvit Web. Every day at midnight UTC the subreddit gets one new mountain under fresh snow. Everyone plays the same mountain, there's one scored run that counts, and the community's lines build up live on the post in the feed.

![Four screens of Untracked Powder: today's mountain in the feed card with every rider's grooves, planning a line with legal-move rings and the "Go straight 2 cells to jump" hint, the skier dropping in, and the result card with a Perfect Line of 100, a Clean line badge, rank, streak chain, patrol rank and the Share to comments button](https://raw.githubusercontent.com/Madhavan20906/Untracked-Powder/master/docs/screens.png)

<div align="center">
<sub>Screenshots are from the local design preview, where the other riders are simulated. On Reddit every groove is a real player.</sub>
</div>

The twist is that **every rider before you leaves tracks, and tracked snow is worth less**. The obvious line is gone within the hour, so the best line at 9 am is not the best line at 9 pm. Each run is a short puzzle about reading the snow the crowd left behind, not reflexes. A Bluebird mountain takes about a minute; a Saturday Big Mountain takes real thought.

| App | Play it | Source | License |
| :--- | :--- | :--- | :--- |
| [developers.reddit.com/apps/untrackedpowder](https://developers.reddit.com/apps/untrackedpowder) | [r/untrackedpowder_dev](https://www.reddit.com/r/untrackedpowder_dev/) (today's mountain is the **pinned post**) | <https://github.com/Madhavan20906/Untracked-Powder> | [MIT](LICENSE) |

---

## Contents

1. [How to play](#1-how-to-play)
2. [The rules, exactly](#2-the-rules-exactly)
3. [Scoring: points, freshness and Line IQ](#3-scoring-points-freshness-and-line-iq)
4. [Hints and help while you plan](#4-hints-and-help-while-you-plan)
5. [Rewinds and the clean line](#5-rewinds-and-the-clean-line)
6. [Ranking and the leaderboards](#6-ranking-and-the-leaderboards)
7. [Streaks and patrol ranks](#7-streaks-and-patrol-ranks)
8. [The daily mountain and the weekly conditions](#8-the-daily-mountain-and-the-weekly-conditions)
9. [Fairness and anti-cheat](#9-fairness-and-anti-cheat)
10. [Reddit-native features](#10-reddit-native-features)
11. [Practice and the archive](#11-practice-and-the-archive)
12. [Every screen, explained](#12-every-screen-explained)
13. [For moderators](#13-for-moderators)
14. [Architecture](#14-architecture)
15. [Accessibility and polish](#15-accessibility-and-polish)
16. [Development](#16-development)
17. [Credits and license](#17-credits-and-license)

---

## 1. How to play

1. **Open today's post** in the subreddit. The card in the feed already shows the date, the condition, the mountain's name, every rider's grooves so far, the rider count and how much snow is still fresh. Tap **Drop in**.
2. **First time?** A seven-step animated **tutorial** opens before your first run: one mountain a day, drawing your line, fresh vs tracked snow, carving and cliff jumps, dead ends and rewinds, Line IQ against the best possible score, and the daily loop. Your own snoovatar skis down the example lines. **Skip** is on every step. Until your first scored run, **How to play** on the feed card and a **How to play** pill in the game header bring it back, and **?** → **Watch the tutorial** replays it any time. After that, short hints appear only at the moment they matter.
3. **Draw your line** from a gate (the flags at the top) down to the lodge, one row at a time:

   | Device | Pick a gate | Step | Undo | Drop in |
   |---|---|---|---|---|
   | Phone / touch | Tap a gate | Drag down the mountain, or tap **↙ ↓ ↘** | **Undo** button, or drag back up your line | **Drop in** button |
   | Desktop | Tap, or **←/→** before the first step | **←** **↓** **→** | `Backspace` | `Enter` |

4. **Rings show your legal next moves.** Trees and rocks block you, and a cliff can only be jumped with speed.
5. **Fill every row** (16 on most days, 20 on Saturdays) and hit **Drop in**. Your skier rides the line, with a live score counter. **Skip** (or Space) jumps to the end.
6. **Your result is your Line IQ**: how close your line came to the best line still open when you dropped in. 100 is a **Perfect Line**.
7. **Not logged in?** You can look at the mountain and plan a line, but riding needs a Reddit account: the button reads **Log in to ride** and opens Reddit's login. Practice runs on past mountains work without logging in.
8. **Share to comments**, check the leaderboard, and come back tomorrow to keep your streak. Your grooves stay on the mountain for everyone after you.

---

## 2. The rules, exactly

The rules are a pure module (`src/shared/rules.ts`). The client and the server both run this same code, so what you see while planning is exactly what the server checks.

**The mountain** is a grid 9 cells wide and 16 rows tall (20 on Big Mountain days):

| Cell | Look | Behaviour |
|---|---|---|
| Snow | Open slope | Rideable. Depth 1 or 2. |
| Stash | Deep, glowing powder | Rideable. Depth 8: the richest cells on the mountain. |
| Tree | Pine | Blocks you. |
| Rock | Grey boulder | Blocks you. |
| Cliff | Rock band with a snow lip | Can only be **jumped**: you fly over it and land on the row below. |

**Gates** are the cells of the top row that aren't blocked or a cliff. You start at one of them.

**Each step** moves you down exactly one row: straight down, or one column left or right.

1. You can't step into a tree, a rock or off the edge.
2. **No squeezing:** a diagonal step is refused when both cells beside the gap are blocked.
3. **Speed:** every straight step adds 1 speed. A diagonal step resets it to 0.
4. **Cliffs:** you may enter a cliff only **straight down** and with **at least 2 speed** (two straight cells right before it). When you step onto a cliff the planner adds the landing cell for you, and you must **land straight**.
5. **Carves:** a diagonal step in the opposite direction to your previous diagonal step (left then right, or right then left) is a carve and adds 1 to your carve chain, up to 5. A straight step, or two diagonals the same way, resets the chain.
6. **Dead ends are allowed.** Trees can box you in, and that's part of the puzzle. The game spots a dead end the moment you make one and tells you exactly how many steps to undo (§4).

**Finishing:** a line is complete when it reaches the bottom row. The server accepts only complete, legal lines.

---

## 3. Scoring: points, freshness and Line IQ

- **Points per ridden cell:** `10 × depth × freshness × (1 + 0.5 × carve chain)`. Everything is kept as integers (`cellUnits` in `src/shared/rules.ts`), so the client, the server and the solver always agree exactly.
- **Air:** the landing cell after a cliff also earns `150 × freshness of the landing`. The cliff cell itself scores nothing.
- **Freshness** depends on how many riders crossed that cell **before you dropped in** (R = riders so far today):

  | Tier | Tracks on the cell | Freshness | Looks like |
  |---|---|---|---|
  | Fresh | 0 | ×1.0 | sparkles |
  | Soft | ≤ max(1, 8% of R) | ×0.6 | faint grooves |
  | Chopped | ≤ max(3, 25% of R) | ×0.3 | crosshatch |
  | Tracked out | more | ×0.1 | corduroy |

- **Fresh cuts:** the cells where you were first today. The result card says *"You were first on N cells"*.
- **First chair:** the first rider of the day gets a **First chair** badge on the result card. Until then the mountain says *"Untouched. Be the first line on Reddit today."*
- **Line IQ:** `floor(100 × your score ÷ the best score possible on the snow as you found it)`. At the moment you drop in, the server runs the exact solver on that snapshot of the mountain, so riding at 00:01 or at 23:59 is equally fair. Raw points depend on when you rode, so they never decide rank.
- **Best possible score:** the result card shows it in points under your score (*"Best possible 460"*). It's the score of the best line that was still open when you dropped in, the same number Line IQ divides by. Ride that line and your score equals the best score, which is a Line IQ of 100.
- **Verdicts** (`iqLabel`):

  | Line IQ | Verdict |
  |---|---|
  | 100 | Perfect line |
  | 90–99 | Pro line |
  | 75–89 | Strong line |
  | 50–74 | Solid |
  | under 50 | Made it down |

- **Why your IQ is lower:** the result card tells you *"N of your cells were already tracked when you dropped in"*.
- **Only one scored run a day.** After it, **Practice** lets you ride as often as you like, but practice never changes your result, rank, streak or the mountain (§11).

---

## 4. Hints and help while you plan

- **Contextual hints, once each.** Each appears the first time it's relevant and is remembered on your device:
  - *Drag from a gate down to the lodge.* (on your first visit)
  - *Tracked snow scores less. Every rider leaves tracks.* (the first time you step on tracks)
  - *S-turns build a carve combo.* (your first carve)
  - *Go straight 2 cells to jump.* (when you're 1–3 rows above a cliff)
- **Legal-move rings** mark the cells you can step to next, and the **↙ ↓ ↘** buttons dim when a direction isn't legal.
- **Dead-end help:** if no legal line can reach the lodge from where you are, the game says *"Dead end. Undo N steps to find a way down."* It works out N with the same rules (`canFinish` and `undosToEscape` in `src/client/lib/planner.ts`), so it's never a guess.
- **The live HUD** shows your rewinds, how fresh your line is so far, your carve multiplier (×1.0 to ×3.5, as five pips) and your speed (two pips; gold when you're fast enough to jump). It never shows points, so you can't probe for the answer (§5).
- **The best-line ghost:** after your run, a switch on the result card draws *the best line still open when you dropped in* over the mountain. That way every run teaches you something.
- **How to ride:** the **?** button opens five illustrated cards (Draw your line, Fresh beats tracked, Carve or fly, Chase the Perfect Line, Ride every day) at any time, with a **Watch the tutorial** button on top.

---

## 5. Rewinds and the clean line

- **Undo is always there.** You can undo, clear, drag back up your line or pick a different gate as often as you like.
- **Every erased step is counted** as a **rewind**, shown live in the HUD and announced to screen readers ("9 of 16 rows, 2 rewinds").
- **No points while planning.** The HUD shows freshness, carve and speed, never a score, so you can't try lines until the number looks good.
- **Clean line:** a run with 0 rewinds earns a **Clean line** badge on the result card and *clean line* in your share comment. Otherwise the card shows *"N rewinds"*.
- **Rewinds never affect rank.** They're a self-reported badge (clamped to 0–999 by the server), shown and shared but never ranked.

---

## 6. Ranking and the leaderboards

Each day has its own leaderboard: a Redis sorted set with one entry per rider, made from their one scored run. The order is:

1. **Highest Line IQ first.** Raw points never decide rank, because they depend on when you rode.
2. **Equal Line IQ shares a rank** (100, 100, 97 → #1, #1, #3).
3. **Within a tie, the earliest rider is listed first.** The first rider to reach the day's top IQ is the **Line of the Day**.

All of this is packed into one number (`lbScore` in `src/server/core/store.ts`):

```
score = Line IQ × 1,000,000
      + tenths of a second left in the UTC day   (at most 864,000)
```

A higher score ranks higher. Each IQ owns its own band, so time can never outweigh a point of IQ, and an earlier run always beats a later one with the same IQ. Your rank is 1 + the number of riders with a strictly higher Line IQ. The rule is written on the leaderboard itself: *"Ranked by Line IQ. Equal IQ shares a rank."*

**Spoiler lock:** today's scores, the leaderboard and other riders' exact lines unlock only **after your run**. The grooves on the snow are always public: they're the puzzle.

**The leaderboard sheet** has three tabs, each showing the top 10 with snoovatars:

| Tab | Ranks by |
|---|---|
| **Today** | Line IQ (raw points shown small under each name). Tap a row to draw that rider's line on the mountain. |
| **This week** | The sum of each rider's Line IQ since Monday (UTC), so a missed day costs points. |
| **Streaks** | Current live streaks of 2 days or more. |

---

## 7. Streaks and patrol ranks

- **Your streak goes up by 1** when you ride today's mountain and your last scored run was yesterday's. Miss a day and the next run starts a new streak at 1.
- **A streak is alive** while your last run was today or yesterday. Broken streaks show as 0 and drop off the Streaks board.
- **Best streak** is kept separately. Practice and past mountains never count toward streaks.
- **The 7-day chain** on the result card shows which of the last seven days you rode (Monday to Sunday), with your current streak beside it.
- **Patrol ranks** reward the long game (`src/shared/progress.ts`):

  | Rank | Runs | Fresh cuts | Perfect Lines |
  |---|---|---|---|
  | Rookie | 0 | 0 | 0 |
  | Patroller | 3 | 15 | 0 |
  | Guide | 7 | 40 | 0 |
  | Powder Hound | 14 | 100 | 0 |
  | Legend | 30 | 250 | 1 |

  The result card shows your rank and exactly what the next one needs (*"Guide: 9 more fresh cuts"*). At Legend it reads *"Top of the mountain"*. When a scored run lifts you to a new rank, the result card shows a **Rank up** badge (*"Rank up: Guide"*).
- **You're getting better:** the result card compares your average Line IQ over the last 7 days with the 7 before (*"Avg 89 ▲20"*).
- **Where it shows:** on the feed card (*"Ride today to keep your 3-day streak alive."*), on the result card, in the Streaks board and as your **subreddit user flair** (*"❄ Patroller · 3-day streak"*; the streak appears from 2 days).

---

## 8. The daily mountain and the weekly conditions

- **Rollover:** a new mountain posts every day at **00:00 UTC**. Untracked Powder **#1 was Friday, 4 December 2026** on r/untrackedpowder_dev. Numbering starts from the first day the app posts in a subreddit.
- **Post title format:** `Untracked Powder #N · Mountain name · Condition`, for example *Untracked Powder #3 · Pilgrim Bowl · Bluebird*. The new post is stickied, and yesterday's is unstickied.
- **Every mountain has a name** (*Pilgrim Bowl*, *Granite Headwall*, *Willow Notch*…) and a snow report.
- **The weekly conditions:**

![Four daily conditions: Bluebird at golden hour, a Storm Day with its hourly refill countdown, Bluebird at night with aurora, and Saturday's taller Big Mountain with two cliff bands](https://raw.githubusercontent.com/Madhavan20906/Untracked-Powder/master/docs/conditions.png)

| Day (UTC) | Condition | Mountain | What's different |
|---|---|---|---|
| Mon, Wed, Fri, Sun | **Bluebird** | 9×16, one cliff band, 4–6 stashes | The sky rotates through midday, golden hour, dusk and a starry night. Art only: the same sky for everyone that day. |
| Tue, Thu | **Storm Day** | 9×16, one cliff band, 4–6 stashes | Snow keeps falling: at the top of every UTC hour all tracks fade to 60% and the mountain partly refills. A *Refill in 47m* chip counts down, so late riders get a second shot at fresh lines. |
| Sat | **Big Mountain** | 9×20, two cliff bands, 6–8 stashes | The longest, hardest day, with alpenglow. |

The condition is shown on the card and as **coloured post flair** in the feed: blue for Bluebird (with the sky, e.g. *Bluebird · Dusk*), slate for Storm Day, rust for Big Mountain. Every result also shows tomorrow's condition (*Next: Storm Day*).

**How a daily mountain is made** (`src/shared/generator.ts`, `src/server/core/days.ts`):

1. The day's date and a fixed salt seed a random generator. It lays down snow depth from noise, tree groves (18–25% of the mountain), 3–6 rocks, cliff bands with a clear 3-cell run-in and an open landing, and stashes, which it favours below cliffs, in tree gaps and near the edges.
2. The exact solver checks the candidate on fresh snow. It is kept only if:
   - the best line has **at least 3 carves** but isn't non-stop zig-zag (the terrain has to ask something of you),
   - the best line rides **at least one stash**,
   - the best line **with a jump** scores at least 80% of the best (jumping is a real option),
   - **no straight line** scores 60% of the best or more,
   - **at least 4 gates** lead to the lodge, and
   - there are **3 genuinely different alternative lines**, each at least 85% as good as the best, so tracking out line #1 really matters.
3. Up to 200 attempts are tried; the first that passes becomes the day's mountain. 365 consecutive days pass in the test suite.
4. Only the attempt number is stored in the post data, so the client rebuilds the **exact same mountain** instantly, and everyone plays it.

---

## 9. Fairness and anti-cheat

The guiding rule: **the device is never trusted with anything that affects a score.**

| Concern | What the game does |
|---|---|
| Faked scores | The client sends only the list of columns, one per row. The server checks every value (`parseCols`), rejects any line that isn't complete and legal (`isCompleteLine`), and **scores it itself** with the same rules. |
| Faked difficulty | Line IQ is computed on the server: it snapshots the tracks at your drop time and runs the exact solver on that snapshot. |
| Riding twice | One scored run per rider per day. The claim is one atomic Redis step (`hSetNX`), so even a double-tapped Drop in can't count twice. |
| Simultaneous drops | Runs on the same day are scored one at a time under a short Redis lock, so every run meets the tracks of every run before it. |
| Probing for the answer | No points are shown while planning, and every erased step is counted as a rewind. |
| Copying the leaders | Today's scores, leaderboard and exact lines unlock only after your run. And because tracked snow is worth less, following someone's line scores worse anyway. |
| Old posts | A run is accepted only on today's mountain. Older posts are closed and open in practice mode. If the day rolls over while you plan, Drop in answers *"Mountain closed"*: *"Fresh snow is on today's post."* |
| Logged-out riders | Scored runs, sharing and joining need a Reddit login; the server refuses them without one. |
| A second device | If you already rode on another device, Drop in answers *"You already rode today."* and shows your line. |
| Network trouble | If the server is busy, your planned line is kept on screen with a **Try again** button, so nothing is lost. |
| Streak farming | Only today's mountain counts, and each day counts once. |
| Leaderboard order | One numeric score built from the rules in §6, so the ordering is exact and identical for everyone. |
| Same mountain for all | Each daily is generated deterministically and posted once under a Redis lock. Two servers racing at midnight can't create two posts (stale-lock takeover after 2 minutes). |
| Broken mountain | Every daily is solver-checked for several good lines before it's posted (§8). |
| Spam | Share comments are limited to one per run and one every 10 seconds; subscribe requests to one every 30 seconds. |
| Spoilers | Share comments show one emoji per row for the quality of the snow, never the route. |

---

## 10. Reddit-native features

Untracked Powder is built so the subreddit itself is the game: the mountain is a shared artifact that the whole community shapes every day.

### Flair
- **Patrol user flair:** "❄ Patroller · 3-day streak": your patrol rank plus your live streak, updated on every scored run. Mods can turn it off.
- **Condition post flair:** every daily is flaired with its condition and sky (*Bluebird · Golden hour*, *Storm Day*, *Big Mountain*) in its own colour, so the feed reads like a trail report.

### Comments
- **Share to comments:** after your run, **Share to comments** posts a spoiler-free card **from your own account**, for example:
  ```
  u/you rode Untracked Powder #3 · Pilgrim Bowl
  Line IQ 100 · 206 pts · 6 fresh cuts · clean line
  ✨✨❄️❄️🌫️✨❄️🪂✨❄️❄️🌫️❄️✨❄️✨🏁
  ```
  One emoji per row: ✨ fresh, ❄️ soft, 🌫️ chopped, 🟫 tracked out, 🪂 air. Your name is always in the card: while the app is unapproved Reddit may post it from the app account instead.
- **Patrol Report:** when a new day starts, the app comments on the new post with yesterday's summary: riders, the Line of the Day with their IQ, and how many Perfect Lines there were. If nobody rode, it says so and invites first chair.
- Sharing is always a separate, clearly labelled choice, once per run. Afterwards the button reads **Shared to comments**. It's never automatic and never required to play.

### Snoovatars
Avatars appear on your **rider marker** during the run and on **every leaderboard tab**. If Reddit's snoovatar lookup comes back empty, the app falls back to the profile picture, and riders without either get a clean monogram.

### Streaks
See §7: on the feed card, the result card, the Streaks board and flair.

### Live community on the post (Devvit Realtime)
- **Live grooves:** every run is drawn onto the mountain **in real time** for everyone who has the post open. By evening the card is a heatmap of the subreddit's line choices.
- **Live ticker:** "u/name just dropped in" appears while you plan.
- **Storm refills** redraw the snow live at the top of each hour.
- **New day:** if you're on yesterday's post at midnight, a banner says *"Fresh snow just fell. Today's mountain is live."* with a **Go** button.

### u/winner's Drop and the Hall of Fame
Yesterday's **Line of the Day** names today's main cliff on a trail sign (*u/couloir_kid's Drop*). The name stays on that mountain for good, in the archive and on the closed post (*"Line of the Day: u/name · 99 IQ. That name stays on this mountain."*). With no riders, the sign reads *Unclaimed*.

### Posts
- One **daily post** each day, created, flaired and stickied automatically, with the previous day's unstickied.
- Old posts stay up as playable practice mountains.

### Join
The result card has a separate **Join the patrol** button so tomorrow's mountain shows up in your feed (`reddit.subscribeToCurrentSubreddit`). Reddit enables subscribing on a player's behalf once the app is approved. Until then the button takes you to the subreddit to join there.

---

## 11. Practice and the archive

Your one scored run is the day's challenge, but the mountain stays open to explore.

**Practice today's mountain:** after your scored run, **Ride again** on the result card (or **Practice → Today's mountain**) lets you *keep trying lines on the snow as it is right now*.

**Past mountains:** the archive lists the last 30 mountains, each with its condition, rider count, **Line of the Day** and, if you rode it, your own Line IQ. Tap one to ride it.

**Rules of practice:**
1. Practice runs score against that day's tracks with the same rules and the same solver, so the Line IQ means the same thing.
2. They're **not ranked**, never change your streak or stats, and **leave no tracks**. The header shows *Practice · not ranked*.
3. Opening an old post goes straight into practice: the mountain is closed for scored runs.

**After a practice run** the result card offers **Ride it again**, **Other days** and **Today**.

---

## 12. Every screen, explained

| Screen | What's on it |
|---|---|
| **Feed card** (inline post) | Wordmark, day number, date and condition. The mountain with every rider's grooves, drawn live. The mountain's name and one hook line: protect your streak before you ride, or see what the crowd did to your line after (*"Since you dropped: 12 riders. 3 of your 5 fresh cuts still untouched."*). Riders, % still fresh and your streak (or *"Untouched. Be the first line on Reddit today."* before anyone has ridden), then **Drop in**, with **How to play** beside it for players who have never ridden. After your run: your Line IQ, **See your line**, your rank today, a countdown to new snow and tomorrow's condition. On a closed post: *This mountain is closed*, the Line of the Day (or *"Nobody rode this mountain."*), and **Ride today's** / **Practice it**. |
| **Tutorial** | Seven animated steps on your first visit, with your snoovatar skiing the example lines. Skip, Back and Next, progress dots, and keyboard support (← → and Esc). Replay it from **How to play** or **?** → **Watch the tutorial**. |
| **Plan** | The mountain, header with name, number, date and condition (plus the storm refill countdown), and the sound, leaderboard and help buttons, plus a **How to play** pill until your first scored run. Legal-move rings, the live HUD (rewinds, fresh %, carve, speed), **↙ ↓ ↘**, Undo, Clear and the row counter that becomes **Drop in**. Contextual hints, the dead-end message and the live ticker. |
| **Ride** | The skier follows your line with snow spray, carve and jump moments, a live score counter and **Skip**. |
| **Result** | Verdict and Line IQ, the Rank up, First chair and Clean line badges (or your rewind count), why your IQ is what it is (tracked cells, fresh cuts), the 7-day chain and streak. Score with the best possible score under it, fresh %, fresh cuts and rank. Patrol rank, the next goal and your IQ trend. "Since you dropped" and the best-line ghost switch. A pull handle on top: drag it down (or tap) to shrink the card and see the mountain and your line, and drag it back up to return. Buttons: Share to comments and Ride again (an unranked practice run on the same mountain), then Join the patrol, Leaderboard, Practice. Footer: your week total and rank, the countdown to new snow and tomorrow's condition. |
| **Leaderboard** | Today, This week and Streaks tabs, top 10 with avatars, your row highlighted, and the ranking rule in one line. Tap a Today row to see that rider's line. |
| **How to ride** | **Watch the tutorial**, then five illustrated cards covering the whole game. |
| **Practice / archive** | Today's mountain plus the last 30 mountains, with Line of the Day and your IQ on each. |
| **Desktop side panel** | On wide screens: *Today on the hill* with riders, % still fresh and the live feed of who just dropped in, Leaderboard and Past mountains buttons, and the keyboard shortcuts. |

---

## 13. For moderators

**Install:** add the app to your subreddit from the Devvit apps directory. On install (and on every upgrade) it creates and pins today's mountain automatically.

**Menu actions:**

| Action | Where | What it does |
|---|---|---|
| Untracked Powder: post today's mountain | Subreddit menu | Creates today's mountain if it doesn't exist yet and opens it. Safe to repeat; it never makes a duplicate. |
| Untracked Powder: health check | Subreddit menu | Checks today's post and pin, sets the post flair if it's missing, and checks the Patrol Report, riders' user flair, your avatar and share comments. Shows a summary and writes each line to the app logs. |

**Settings:**

| Setting | Default | Effect |
|---|---|---|
| Award patrol flair | On | Shows each rider's patrol rank and live streak as user flair. |

**Scheduled jobs:**
- `new-day` at 00:00 UTC creates the new mountain, pins it, unpins yesterday's, records yesterday's Line of the Day, posts the Patrol Report and tells open posts that fresh snow fell.
- `storm-tick` at the top of every hour refills the snow on Storm Days. It also re-runs day creation, which is idempotent, so a failed midnight run is filled in within the hour.

**To show post flair in the feed:** Mod Tools → Post flair → turn on post flair for the community.

---

## 14. Architecture

Untracked Powder is a **Devvit Web** app: a React client running inside the Reddit post, and a Hono server running on Reddit's Devvit runtime with Redis, Realtime, the scheduler and the Reddit API.

```
            ┌──────────────────────── Reddit post ─────────────────────────┐
            │  inline.html (feed card)          game.html (expanded view)  │
            │  live grooves · hook · streak     intro · plan · ride ·      │
            │                                   result · leaderboard ·     │
            │                                   help · practice/archive    │
            │      React 19 + Canvas2D renderer + the shared rules         │
            └───────────────┬──────────────────────────────▲───────────────┘
                            │ fetch /api/*                 │ Realtime: runs,
                            ▼                              │ refills, new day
┌───────────────────────── Devvit server (Hono on Node) ───┴───────────────────┐
│  routes/api.ts        init · run · share · subscribe · onboarded ·           │
│                       leaderboard · archive · day/:dayId                     │
│  routes/internal.ts   scheduler (new-day, storm-tick) · install/upgrade      │
│                       trigger · menu (post-today, health)                    │
│                                                                              │
│  core/days.ts     generate + lock + post the daily, flair, sticky,           │
│                   Line of the Day, Patrol Report, storm refills              │
│  core/store.ts    Redis keys, ranking score, run lock, stats, avatars        │
│  core/health.ts   the mod health check                                       │
│                                                                              │
│  Redis: all game state      Realtime: channel ft_{YYYYMMDD}                  │
│  Reddit API: posts, comments, flair, sticky, subscribe, snoovatars           │
└──────────────────────────────────────────────────────────────────────────────┘

  src/shared (used by both sides)
    rules.ts      steps, cliffs, carves, freshness tiers, scoring, Line IQ
    solver.ts     exact dynamic-programming solver: best line, best jump line
    generator.ts  seeded mountains with the validation rules in §8
    daily.ts      UTC days, weekly conditions, skies, names and reports
    progress.ts   patrol ranks and the IQ trend
    encoding.ts   line ⇄ compact string, input validation
    api.ts        request/response types, share card, shared ranks
```

### Shared code: one rule set for client and server
- **`rules.ts`:** every step rule (`stepFail`), cliff speed, carve chains and integer scoring (`scoreLine`). The client uses it to draw rings, the HUD and the ride; the server uses it to verify and score. Because it's the same function, the server's result always agrees with what the player saw.
- **`solver.ts`:** an exact dynamic program over `(row, column, last move, carve chain, speed, jumped)`. It returns the **proven best** line for any snow state, and the best line that includes a jump. It's tested against brute force on 200 random grids. The server runs it at every drop to grade Line IQ.
- **`generator.ts`:** seeded random mountains plus the validation filter described in §8.

### A run, end to end
1. **Open:** the feed card draws the mountain from the post data before any network call. `GET /api/init` returns the day, the tracks, the rider count, recent lines (scores hidden until you've ridden), your stats, 14-day history, avatar and run if any, the top 10 if unlocked, and the next refill and rollover times.
2. **Plan:** everything runs locally for instant feedback: rings, HUD, hints and dead-end detection. Nothing is sent while you plan.
3. **Drop in:** `POST /api/run` sends only the columns and your rewind count. Under the day's run lock the server snapshots the tracks, scores your line, solves the best line on that snapshot, computes Line IQ and atomically claims your one run. Then it adds your tracks, updates the leaderboard, recent lines, your stats, streak, history, weekly total and flair, and **broadcasts the run over Realtime** to every open post for that day (the grooves draw in live).
4. **Share:** `POST /api/share` builds the spoiler-free card and posts it as the player, falling back to the app account with the player's name.

### The daily rollover
The scheduler calls `ensureDay(today)`:
1. Take the day's lock in Redis (with stale-lock takeover after 2 minutes).
2. Generate the mountain and work out the day number.
3. Record yesterday's Line of the Day on yesterday's mountain (Hall of Fame) and name today's cliff after them.
4. Create the post, save the day, set the post flair, sticky today's post and unsticky yesterday's.
5. Post the Patrol Report and tell yesterday's open posts that fresh snow fell.

If any step before posting fails, the lock is released so the next hourly run retries.

### Redis data model (`core/store.ts`)

| Key | Type | Holds |
|---|---|---|
| `ft:day:{date}` | hash | Generator attempt, day number, mountain name, condition, sign name, post id, Line of the Day, creation lock |
| `ft:today`, `ft:days`, `ft:epoch` | string, zset, string | Current day; list of all days; the first day (day #1) |
| `ft:day:{date}:tracks` | hash | Cell → number of riders who crossed it |
| `ft:day:{date}:riders` | string | Riders today |
| `ft:day:{date}:runs` | hash | Rider → their one run (line, score, IQ, best line, fresh cuts, carves, jumps, snow per row, rewinds, avatar, shared) |
| `ft:day:{date}:lb` | zset | Leaderboard: rider → ranking score |
| `ft:day:{date}:recent` | zset | The latest 300 lines, for the grooves and ticker |
| `ft:day:{date}:refill`, `ft:day:{date}:runlock` | string | Last storm refill; the short run lock |
| `ft:user:{id}` | hash | Streak, best streak, last day, runs, IQ total, Perfect Lines, fresh cuts, onboarded, name |
| `ft:user:{id}:hist` | hash | Day → Line IQ (the 7-day chain and the trend) |
| `ft:week:{monday}` | zset | Weekly standings: rider → total Line IQ |
| `ft:streaks` | zset | Rider → current streak |
| `ft:avatar:{name}` | string | Snoovatar URL (30 days) or a short-lived "none" marker (6 hours) |
| `ft:post:{postId}` | string | Which day a post shows |
| `ft:rl:{id}:{action}` | string | Rate limits for share and subscribe |

### Reliability
- **Idempotent daily creation:** a lock per day, a takeover if a run dies, and an hourly safety run.
- **Ordered scoring:** a per-day run lock (Redis `SET NX` with a 10-second expiry), so simultaneous drops are scored in order and a crashed holder never blocks the day.
- **Never blocks play:** flair, sharing, sticky, realtime and the Patrol Report are each wrapped so a Reddit API failure is logged and the game carries on.
- **Logs for every important step:** each failure logs one `[ft]` line, and the mod health check writes `[ft] health:` lines, so behaviour on Reddit can be verified from `devvit logs`.
- **Seeds never change:** the generator salt (`untracked/v1`) is fixed, so every past mountain can be rebuilt exactly.

---

## 15. Accessibility and polish

- **Not colour alone:** each snow tier has its own texture (sparkles, faint grooves, crosshatch, corduroy) as well as its shade, and share cards use distinct emoji.
- **Accessible:** full keyboard play (←/→ to pick a gate, ← ↓ → to step, Backspace to undo, Enter to drop in, Space, Enter or Esc to skip the ride; ← → and Esc in the tutorial), labelled controls, visible focus rings, `prefers-reduced-motion` support (no floating score pop-ups, count-up or tutorial animation: each tutorial scene shows its finished picture), live-region announcements ("9 of 16 rows, 2 rewinds" and the result), and layouts that work from 390 px phones up to desktop with a side panel. No scrolling during play.
- **Sound and touch:** all sound is synthesised with the WebAudio API (wind, carve swishes, landing thumps, and a chime at the lodge for a line of 75 IQ or better) and starts **muted**. Haptic taps play on supported phones.
- **Handmade look:** a poster-style alpine world with snowy pines, rock bands, a glowing lodge and rotating skies, set in Big Shoulders Display and Barlow. All graphics are drawn in code on Canvas2D; there are no image or audio assets apart from the app icon.

---

## 16. Development

**Requirements:** Node 24 or newer, and a Reddit account with the Devvit CLI.

```bash
npm install
npm run login        # authenticate the Devvit CLI
npm run dev          # devvit playtest on your test subreddit (live reload)
npm run preview      # design preview: every screen with a mocked API in a normal browser
npm test             # rules, solver vs brute force, 365-day generator, planner, ranks, server routes
npm run test:types   # TypeScript, client, server and shared
npm run lint         # ESLint
npm run simulate     # crowd calibration: 300 simulated riders over 6 days
npm run gen:report   # generator statistics over a year
npm run build        # Vite build of client + server into dist/
npm run deploy       # types + lint + tests + build + devvit upload
```

> `devvit upload` uploads whatever is in `dist/` and doesn't build first. Use `npm run deploy` (or run `npm run build` before uploading). After uploading, run `npx devvit install <subreddit> untrackedpowder` to move the subreddit to the new version.

**Calibration:** the scoring constants were tuned with `npm run simulate`, which sends 300 riders down 6 days (30% solver-optimal, 40% noisy planners, 20% who follow the most-tracked line, 10% random):

| Metric | Result | Target |
|---|---|---|
| Best line differs from rider 1's best, by rider 50 | 91% of cells | ≥30% |
| Median Line IQ: random / follower / noisy planner / optimal | 49 / 54 / 89 / 100 | random < 50, optimal 100 |
| Rideable cells still fresh or soft at rider 300 | 16% | ≥15% |

Raw curve: [`docs/calibration.csv`](docs/calibration.csv) · summary: [`docs/calibration.txt`](docs/calibration.txt).

**Stack:**
- Devvit Web 0.15.6
- React 19 and TypeScript 6
- Hono 4 on Node, with `@hono/node-server`
- Vite 8
- Vitest 3

**Layout:**
```
src/
  client/   inline.tsx (feed card), game.tsx (app), ui/ (sheets, intro, canvas), render/ (Canvas2D stage, terrain, tracks), lib/ (api, audio, planner, realtime day hook)
  server/   index.ts, routes/ (api, internal), core/ (days, store, health)
  shared/   rules, solver, generator, daily, progress, encoding, api types
tests/      core, planner, progress and server-route tests
scripts/    simulate.ts, gen-report.ts
devvit.json  post entrypoints, permissions, menu, triggers, scheduler, settings
```

---

## 17. Credits and license

- **Code:** © 2026 Madhavan20906, released under the [MIT License](LICENSE). Parts of the build configuration started from Reddit's Devvit Web template (BSD 3-Clause); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- **Fonts:**
  - Big Shoulders Display (SIL Open Font License) via `@fontsource/big-shoulders-display`.
  - Barlow and Barlow Condensed (SIL Open Font License) via `@fontsource/barlow` and `@fontsource/barlow-condensed`.
- **Graphics and sound:** all generated in code. There are no third-party game assets, copyrighted characters or Reddit logos.

Built in November and December 2026 for Reddit's daily game hackathon on Devpost.
