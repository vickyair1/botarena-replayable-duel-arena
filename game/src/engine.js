// BotArena duel engine: sealed-bid delivery orders, played twice with seats swapped.
// Rules (brief, exactly): 30 orders, size 1-5, ceiling 8-28, 24 capacity per bot per
// playing, cost 3/unit, a bid is valid only above cost, at most the ceiling, and with
// enough capacity left; the lowest valid bid wins, ties go to the fixed seat priority
// (Seat 1, the left seat); the winner spends capacity and earns bid minus cost; no
// valid bid means the order goes to nobody. Higher two-playing total wins, equal draws.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 0; // Seat 1 (left) wins equal bids, always, shown in the UI.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ordersForSeed(seed) {
  const rand = mulberry32(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rand() * 5);        // 1..5 capacity units
    const ceiling = 8 + Math.floor(rand() * 21);    // 8..28 points
    orders.push({ index: i, size, ceiling });
  }
  return orders;
}

export function costOf(order) { return COST_PER_UNIT * order.size; }

export function isValidBid(bid, order, capacityLeft) {
  return Number.isInteger(bid) && bid > costOf(order) && bid <= order.ceiling
    && capacityLeft >= order.size;
}

export function whyBidInvalid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return 'passed';
  if (!Number.isInteger(bid)) return 'not an integer';
  if (capacityLeft < order.size) return `needs ${order.size} capacity, only ${capacityLeft} left`;
  if (bid <= costOf(order)) return `bid ${bid} is not above cost ${costOf(order)}`;
  if (bid > order.ceiling) return `bid ${bid} is above ceiling ${order.ceiling}`;
  return '';
}

// One playing of the 30 orders. seatBots[0] sits in Seat 1 (tie priority), seatBots[1]
// in Seat 2. Each bot sees only the visible state: order, own capacity, orders left,
// own score, and the public history of this playing so far.
export function playLeg(seed, seatBots, leg) {
  const orders = ordersForSeed(seed);
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const rows = [];
  for (const order of orders) {
    const bids = seatBots.map((bot, seat) => {
      const visibleState = {
        seed, leg, seat, orderIndex: order.index, ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size, ceiling: order.ceiling, cost: costOf(order),
        capacityLeft: capacity[seat], myScore: score[seat],
        history: rows.map((r) => ({ size: r.size, ceiling: r.ceiling, bids: r.bids, winnerSeat: r.winnerSeat })),
      };
      const bid = bot.bid(visibleState);
      return bid === undefined ? null : bid;
    });
    const valid = bids.map((bid, seat) => isValidBid(bid, order, capacity[seat]));
    let winnerSeat = -1;
    if (valid[0] && valid[1]) winnerSeat = bids[0] <= bids[1] ? SEAT_PRIORITY : 1 - SEAT_PRIORITY;
    else if (valid[0]) winnerSeat = 0;
    else if (valid[1]) winnerSeat = 1;
    let profit = 0;
    if (winnerSeat >= 0) {
      profit = bids[winnerSeat] - costOf(order);
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    rows.push({
      leg, index: order.index, size: order.size, ceiling: order.ceiling, cost: costOf(order),
      bids, valid, winnerSeat, profit,
      capacityAfter: [...capacity], scoreAfter: [...score],
      reason: explainOrder(order, bids, valid, winnerSeat, seatBots),
    });
  }
  return { leg, seatBotIds: seatBots.map((b) => b.id), rows, score, capacityLeft: capacity };
}

export function explainOrder(order, bids, valid, winnerSeat, seatBots) {
  const name = (seat) => seatBots[seat].name;
  if (winnerSeat < 0) {
    const parts = bids.map((bid, seat) => bid === null
      ? `${name(seat)} passed`
      : `${name(seat)} bid ${bid} (${whyBidInvalid(bid, order, START_CAPACITY) || 'invalid'})`);
    return `No valid bid, order goes to nobody. ${parts.join('; ')}.`;
  }
  const loser = 1 - winnerSeat;
  if (valid[loser] && bids[0] === bids[1]) {
    return `Equal bids at ${bids[0]}: fixed seat priority gives it to Seat 1, ${name(winnerSeat)}.`;
  }
  if (valid[loser]) return `${name(winnerSeat)} wins with the lower valid bid ${bids[winnerSeat]} against ${bids[loser]}.`;
  if (bids[loser] === null) return `${name(winnerSeat)} wins unopposed at ${bids[winnerSeat]}; ${name(loser)} passed.`;
  return `${name(winnerSeat)} wins at ${bids[winnerSeat]}; ${name(loser)}'s bid ${bids[loser]} was invalid.`;
}

// A full duel: the same 30 orders twice, seats swapped, capacity reset to 24 each
// playing. Totals are per bot (not per seat), so seat priority cancels across legs.
export function runDuel(seed, botA, botB) {
  const leg1 = playLeg(seed, [botA, botB], 1);
  const leg2 = playLeg(seed, [botB, botA], 2);
  const totals = [leg1.score[0] + leg2.score[1], leg1.score[1] + leg2.score[0]];
  const log = {
    game: 'botarena', version: 1, seed,
    bots: [botA.id, botB.id], seatPriority: 'Seat 1 (left) wins equal bids',
    orders: ordersForSeed(seed), legs: [leg1, leg2], totals,
    winner: totals[0] === totals[1] ? 'draw' : (totals[0] > totals[1] ? botA.id : botB.id),
  };
  log.hash = duelLogHash(log);
  return log;
}

// Short deterministic hash of the canonical duel log (FNV-1a over its JSON, 8 hex).
export function duelLogHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function exportDuelLogJson(log) { return JSON.stringify(log, null, 2); }

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || log.game !== 'botarena' || !Array.isArray(log.legs) || log.legs.length !== 2
    || !Number.isInteger(log.seed) || !Array.isArray(log.totals)) {
    throw new Error('Not a BotArena duel log: expected {game:"botarena", seed, legs[2], totals}.');
  }
  const recomputed = duelLogHash(log);
  if (log.hash && log.hash !== recomputed) {
    throw new Error(`Log hash mismatch: file says ${log.hash}, contents hash to ${recomputed}.`);
  }
  return log;
}
