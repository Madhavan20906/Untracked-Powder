# Devvit platform feedback (for the developer survey)

Observations from building Untracked Powder on Devvit Web 0.15.6.

## What worked well
- The `@devvit/web` type definitions are the most reliable reference; reading `node_modules/@devvit/*/*.d.ts` answered every API question.
- `postData` (≤2 KB) is ideal for deterministic games: the client renders the full scene before any request.
- `redis.hSetNX` makes "one run per user per day" a single atomic call.

## Friction
- **No Redis list commands** (`LPUSH`/`LTRIM`). We emulated a capped recent-list with a timestamp-scored sorted set and `zRemRangeByRank`.
- **No pipelining.** The submit path issues about 20 small Redis calls (one `hIncrBy` per cell). A `multi()` that returns typed results, or an `hIncrByMany`, would help.
- **`permissions.reddit.asUser`**: the schema says these "are not currently in use, set scope to user", while the `subscribeToCurrentSubreddit` docs say to list `SUBSCRIBE_TO_SUBREDDIT` in `asUser`. These two instructions conflict.
- **`create-devvit`** needs an interactive browser login before scaffolding; a `--template` path that works offline would help CI and agents.
- **Vite plugin:** bare CSS `@import` of npm packages (Fontsource) failed to resolve from `src/client`. We had to add a `resolve.alias`.
- **npm 11** blocks the install scripts for `esbuild`/`protobufjs` by default; the template README could mention `npm approve-scripts`.
- **Realtime** has no documented message-size limit or rate limit, and no presence count.
- **The scheduler** doesn't state that cron is UTC (it appears to be).

## Requests
1. Batch Redis / transactions with typed results.
2. Realtime presence (`viewers on this post`) for social games.
3. A local mock of `@devvit/web/client` (`context`, `requestExpandedMode`, realtime) so the UI can be developed and screenshot-tested outside Reddit. We wrote our own stub.
