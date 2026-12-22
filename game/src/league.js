// BotArena league tools: round-robin leaderboard and bot version comparison.
// Both run the real duel engine on fixed seed sets, so every table is reproducible.
import { runDuel } from './engine.js';

export const LEAGUE_SEEDS = [11, 23, 37, 42, 58, 71, 84, 97, 103, 128, 141, 167, 183, 199, 211, 227, 241, 257, 271, 293];
export const COMPARE_SEEDS = [7, 19, 42, 64, 88, 101, 130, 154, 178, 202, 226, 250];

// Round-robin: every pair meets on every league seed; each duel already plays both
// seat orders (leg 2 swaps seats), so seat priority cancels. 3 points a win, 1 a draw.
export function runRoundRobin(bots, seeds = LEAGUE_SEEDS) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const log = runDuel(seed, bots[i], bots[j]);
        duels.push(log);
        const a = table.get(bots[i].id); const b = table.get(bots[j].id);
        a.played++; b.played++;
        a.scoreFor += log.totals[0]; a.scoreAgainst += log.totals[1];
        b.scoreFor += log.totals[1]; b.scoreAgainst += log.totals[0];
        if (log.totals[0] > log.totals[1]) { a.wins++; b.losses++; a.points += 3; }
        else if (log.totals[0] < log.totals[1]) { b.wins++; a.losses++; b.points += 3; }
        else { a.draws++; b.draws++; a.points += 1; b.points += 1; }
      }
    }
  }
  const rows = [...table.values()].map((r) => ({
    ...r, avgScore: r.scoreFor / r.played, diff: r.scoreFor - r.scoreAgainst,
  })).sort((x, y) => y.points - x.points || y.diff - x.diff || y.avgScore - x.avgScore);
  return { rows, duels, seeds };
}

// Version comparison: version X and version Y each face the SAME opponents on the
// SAME seeds. Reports totals, the difference, and every order whose result changed
// (different winner or different profit for the versioned bot).
export function compareBotVersions(botX, botY, opponents, seeds = COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0; let totalY = 0; let winsX = 0; let winsY = 0;
  for (const opp of opponents) {
    let scoreX = 0; let scoreY = 0; let oppVsX = 0; let oppVsY = 0;
    for (const seed of seeds) {
      const logX = runDuel(seed, botX, opp);
      const logY = runDuel(seed, botY, opp);
      scoreX += logX.totals[0]; oppVsX += logX.totals[1];
      scoreY += logY.totals[0]; oppVsY += logY.totals[1];
      if (logX.totals[0] > logX.totals[1]) winsX++;
      if (logY.totals[0] > logY.totals[1]) winsY++;
      for (let leg = 0; leg < 2; leg++) {
        for (let idx = 0; idx < 30; idx++) {
          const rx = logX.legs[leg].rows[idx]; const ry = logY.legs[leg].rows[idx];
          // The versioned bot sits in Seat 1 in leg 1, Seat 2 in leg 2 (both logs).
          const seat = leg === 0 ? 0 : 1;
          const wonX = rx.winnerSeat === seat; const wonY = ry.winnerSeat === seat;
          const profitX = wonX ? rx.profit : 0; const profitY = wonY ? ry.profit : 0;
          if (wonX !== wonY || profitX !== profitY || rx.bids[seat] !== ry.bids[seat]) {
            changedOrders.push({
              opponent: opp.name, seed, leg: leg + 1, order: idx + 1,
              size: rx.size, ceiling: rx.ceiling,
              bidX: rx.bids[seat], bidY: ry.bids[seat],
              resultX: wonX ? `won +${profitX}` : 'lost/passed',
              resultY: wonY ? `won +${profitY}` : 'lost/passed',
              delta: profitY - profitX,
            });
          }
        }
      }
    }
    totalX += scoreX; totalY += scoreY;
    perOpponent.push({ opponent: opp, scoreX, scoreY, oppVsX, oppVsY, diff: scoreY - scoreX });
  }
  changedOrders.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return {
    botX, botY, opponents, seeds, perOpponent, changedOrders,
    totalX, totalY, diff: totalY - totalX, winsX, winsY,
    duelsEach: opponents.length * seeds.length,
  };
}
