# BotArena — a replayable duel arena for autonomous bots

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/vickyair1/botarena-replayable-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/vickyair1/botarena-replayable-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Bounty page: https://make.fun/c/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

BotArena is a complete, offline browser app in which autonomous bot strategies compete
in **sealed-bid delivery-order duels**. Watch a duel order by order, replay a loss move
by move from its seed, run a round-robin leaderboard, and compare two versions of your
own bot on identical tasks.

## Open the app

No build step, no network requests, plain static files. Serve the `game/` folder with
any static server and open it in desktop Chrome:

```sh
node serve.ts            # serves game/ on http://localhost:8080
# or: python3 -m http.server -d game 8080
```

`main.ts` (Node 22) is the make.fun entry program: it copies `game/` and
`screenshots/` to `/output` and writes `dossier.json` with the vendored make.fun
library (`MAKEFUN_OUTPUT_DIR=out node main.ts` to run it locally).

## The duel (first discipline: sealed-bid delivery orders)

- Exactly **30 delivery orders** per playing. Each order needs **1–5 capacity units**
  and has a **price ceiling of 8–28 points**.
- Each bot starts each playing with **24 capacity units**. Cost is **3 points per unit**.
- On every order both bots see the order size, the ceiling and their own remaining
  capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if it is **above cost**, **not above the ceiling**, and the bot
  has **enough capacity left**. The **lowest valid bid wins**; on equal bids the fixed
  seat priority decides (**Seat 1, the left seat** — shown in the app). No valid bid:
  the order goes to nobody.
- The winner spends the capacity and earns **bid − cost**.
- The same 30 orders are **played twice with the seats swapped** (capacity reset to 24).
  Higher total wins the duel; equal totals are a draw.

Determinism: the same seed and the same two bots always produce exactly the same duel
log. The seed and a short hash of the log (`#xxxxxxxx`) are shown big on the Arena and
Replay screens, and Replay re-derives the log from the seed to prove it.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step forward and
   back through all 60 orders with both bids, the winner, capacity left and running
   score visible.
2. **Replay** — open any finished duel from its seed, step through every order, and read
   why each order was won or lost (lower bid, seat priority, pass, invalid bid).
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat orders via
   the two playings, 20 fixed seeds), with wins/draws/losses, league points (3/1/0)
   and average score.
4. **Compare versions** — Taktik v1 vs Taktik v2 against the same three opponents on
   the same 12 seeds: total difference, per-opponent table, and the orders where the
   result changed, biggest swings first.
5. **Developer** — the bot interface, plus JSON export and import of a full duel log
   (import verifies the log hash against its contents).

Built-in deterministic bots: **Sprint** (cost + 1 volume), **Marge** (85% of ceiling,
margin), **Taktik v2** (scarcity pricing per capacity unit; v1 kept for comparison),
**Zufall-fix** (seeded pseudo-random), **Kapitän** (capacity guard), **Spiegel**
(mirrors the last winning margin).

## Bot interface — add your own bot

A bot is a JavaScript object in `game/src/bots.js` with a `bid(state)` function that
receives only the visible state and returns an integer bid or `null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', color: '#7aa2ff',
  blurb: 'What it does, in one line.',
  bid(state) {
    // state: { seed, leg, seat, orderIndex, ordersLeft, size, ceiling, cost,
    //          capacityLeft, myScore, history: [{ size, ceiling, bids, winnerSeat }] }
    if (state.capacityLeft < state.size) return null; // pass
    return state.cost + 2; // integer, above cost, at most the ceiling
  },
};
```

Add it to `ALL_BOTS` in the same file and it appears in every picker and in the
leaderboard. Keep it deterministic (seed randomness from `state.seed`, like
Zufall-fix) so replays stay exact. To compare two versions of your bot, register both
and point `compareBotVersions` in `game/src/league.js` at them.

## Layout

- `game/index.html` — the app shell and styles (opens directly, no build step)
- `game/src/engine.js` — duel rules, seeded orders, log hash, JSON export/import
- `game/src/bots.js` — the bot interface and the built-in reference bots
- `game/src/league.js` — round-robin leaderboard and version comparison
- `game/src/app.js` — the five screens
- `screenshots/` — the four screens (arena, replay, leaderboard, comparison)
- `main.ts`, `vendor/makefun-game.ts`, `serve.ts`, `shots.json` — make.fun kit plumbing

MIT licensed — see `LICENSE`.
