// BotArena reference bots. The bot interface: a bot is { id, name, blurb, bid(state) }
// where bid receives ONLY the visible state { seed, leg, seat, orderIndex, ordersLeft,
// size, ceiling, cost, capacityLeft, myScore, history } and returns an integer bid or
// null to pass. Every bot here is deterministic: same state, same bid, every time.
import { mulberry32 } from './engine.js';

function clampBid(state, wanted) {
  if (state.capacityLeft < state.size) return null;
  const bid = Math.min(state.ceiling, Math.max(state.cost + 1, Math.round(wanted)));
  return bid > state.cost && bid <= state.ceiling ? bid : null;
}

// Sprint: bids cost+1 to win volume; profit is thin but capacity turns over fast.
export const sprintBot = {
  id: 'sprint', name: 'Sprint', color: '#38e1c6',
  blurb: 'Bids cost + 1 on everything it can carry. Wins volume, earns 1 point a win.',
  bid: (s) => clampBid(s, s.cost + 1),
};

// Marge: bids for margin, near the ceiling; wins only when the rival passes or errs.
export const margeBot = {
  id: 'marge', name: 'Marge', color: '#ffb454',
  blurb: 'Bids 85% of the ceiling. Rare wins, fat profit when they land.',
  bid: (s) => (s.ceiling - s.cost >= 4 ? clampBid(s, s.cost + 0.85 * (s.ceiling - s.cost)) : null),
};

// Taktik: adapts to remaining capacity and orders left. Capacity is the scarce
// resource (24 units for ~90 units of orders), so it prices each unit by scarcity:
// early and capacity-rich it bids low, late or capacity-poor it holds out for margin,
// and it only spends big capacity on orders whose ceiling pays well per unit.
export function makeTaktikBot(version) {
  return {
    id: `taktik-v${version}`, name: `Taktik v${version}`, color: version === 2 ? '#7aa2ff' : '#b48cff',
    blurb: version === 2
      ? 'Scarcity pricing v2: values capacity by orders left, skips thin big orders, spends freely at the end.'
      : 'Scarcity pricing v1: margin target rises as capacity per remaining order falls.',
    bid(s) {
      if (s.capacityLeft < s.size) return null;
      const headroom = s.ceiling - s.cost;
      if (headroom < 1) return null;
      const perOrder = s.capacityLeft / s.ordersLeft; // capacity available per remaining order
      const payPerUnit = headroom / s.size;
      if (version === 2) {
        // Capacity is the scarce resource: 24 units against ~90 units of orders, and
        // a rival that spends early cannot bid late. So v2 prices margin per unit:
        // it passes orders whose ceiling pays thinly per capacity unit, bids a fat
        // share of the headroom on rich ones (still under a pure margin bot), raises
        // that share as its capacity per remaining order falls, and only drops to
        // cost+1 in the last orders, when leftover capacity is about to be worthless.
        if (s.ordersLeft <= 3) return clampBid(s, s.cost + Math.max(1, headroom * 0.3));
        if (payPerUnit < 1.7 && s.ordersLeft > 6) return null;
        const scarcity = Math.min(1, Math.max(0, 1.1 - perOrder)); // 0 rich .. 1 poor
        const share = 0.64 + 0.18 * scarcity;
        return clampBid(s, s.cost + Math.max(1, headroom * share));
      }
      const share = perOrder > 1 ? 0.25 : perOrder > 0.6 ? 0.45 : 0.7;
      return clampBid(s, s.cost + Math.max(1, headroom * share));
    },
  };
}
export const taktikV1Bot = makeTaktikBot(1);
export const taktikV2Bot = makeTaktikBot(2);

// Zufall-fix: seeded pseudo-random margin, fixed forever by seed+leg+order+seat.
export const zufallFixBot = {
  id: 'zufall-fix', name: 'Zufall-fix', color: '#ff7a9e',
  blurb: 'Seeded pseudo-random bid between cost + 1 and the ceiling. Same seed, same bids.',
  bid(s) {
    const rand = mulberry32((s.seed * 2654435761) ^ (s.leg * 40503) ^ (s.orderIndex * 65599) ^ (s.seat * 97));
    return clampBid(s, s.cost + 1 + rand() * Math.max(0, s.ceiling - s.cost - 1));
  },
};

// Kapitän: guards capacity for small, rich orders; only bids big when pay per unit is high.
export const kapitaenBot = {
  id: 'kapitaen', name: 'Kapitän', color: '#9ee37d',
  blurb: 'Capacity guard: cheap on small rich orders, passes big thin ones, dumps capacity late.',
  bid(s) {
    if (s.capacityLeft < s.size) return null;
    const headroom = s.ceiling - s.cost;
    if (headroom < 1) return null;
    if (s.ordersLeft <= 4) return clampBid(s, s.cost + 1);
    if (s.size >= 4 && headroom / s.size < 2.2) return null;
    return clampBid(s, s.cost + Math.max(1, headroom * (s.size <= 2 ? 0.3 : 0.5)));
  },
};

// Spiegel: mirrors the rival's last winning margin, shaving one point off it.
export const spiegelBot = {
  id: 'spiegel', name: 'Spiegel', color: '#ffd93d',
  blurb: 'Watches public history: bids one under the last winning bid, scaled to this order.',
  bid(s) {
    if (s.capacityLeft < s.size) return null;
    const past = [...s.history].reverse().find((h) => h.winnerSeat >= 0 && h.bids[h.winnerSeat] !== null);
    if (!past) return clampBid(s, s.cost + Math.max(1, (s.ceiling - s.cost) * 0.4));
    const lastMarginPerUnit = (past.bids[past.winnerSeat] - 3 * past.size) / past.size;
    return clampBid(s, s.cost + Math.max(1, lastMarginPerUnit * s.size - 1));
  },
};

export const ALL_BOTS = [sprintBot, margeBot, taktikV2Bot, zufallFixBot, kapitaenBot, spiegelBot];
export const BOT_BY_ID = Object.fromEntries(
  [...ALL_BOTS, taktikV1Bot].map((b) => [b.id, b]),
);
