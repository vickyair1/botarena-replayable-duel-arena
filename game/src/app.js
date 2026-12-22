// BotArena app: Arena (live duel), Replay (step a finished duel from its seed),
// Leaderboard (round-robin), Compare (bot version X vs Y), Developer (bot interface,
// duel-log JSON export/import). Everything runs offline from these static files.
import { runDuel, exportDuelLogJson, importDuelLogJson, START_CAPACITY } from './engine.js';
import { ALL_BOTS, BOT_BY_ID, taktikV1Bot, taktikV2Bot, sprintBot, margeBot, zufallFixBot } from './bots.js';
import { runRoundRobin, compareBotVersions, LEAGUE_SEEDS, COMPARE_SEEDS } from './league.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const state = {
  tab: 'arena',
  arena: { a: 'marge', b: 'taktik-v2', seed: 49, cursor: 0, playing: false, timer: null },
  replay: { a: 'marge', b: 'taktik-v2', seed: 49, cursor: 60, imported: null, note: '' },
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const botOptions = (sel) => [...ALL_BOTS, taktikV1Bot]
  .map((b) => `<option value="${b.id}" ${b.id === sel ? 'selected' : ''}>${esc(b.name)}</option>`).join('');

// Flatten a duel log into 60 steps with per-bot running totals (A left, B right).
function duelSteps(log) {
  const steps = [];
  let totalA = 0; let totalB = 0;
  log.legs.forEach((leg, li) => {
    leg.rows.forEach((row) => {
      const seatOfA = li === 0 ? 0 : 1;
      const winnerBot = row.winnerSeat < 0 ? -1 : (row.winnerSeat === seatOfA ? 0 : 1);
      if (winnerBot === 0) totalA += row.profit;
      if (winnerBot === 1) totalB += row.profit;
      steps.push({
        ...row, legNo: li + 1, seatOfA, winnerBot,
        bidA: row.bids[seatOfA], bidB: row.bids[1 - seatOfA],
        capA: row.capacityAfter[seatOfA], capB: row.capacityAfter[1 - seatOfA],
        totalA, totalB,
      });
    });
  });
  return steps;
}

function botCard(bot, seatLabel, score, capacity, bid, isWinner) {
  const pct = Math.round((capacity / START_CAPACITY) * 100);
  return `<div class="card botcard grow" style="border-top:6px solid ${bot.color}">
    <div class="seat">${seatLabel}${seatLabel.includes('Seat 1') ? ' · tie priority' : ''}</div>
    <div class="botname" style="color:${bot.color}">${esc(bot.name)}${isWinner ? ' ★' : ''}</div>
    <div class="bigscore">${score}</div>
    <div class="mut small">points (both playings)</div>
    <div class="capbar"><div class="capfill" style="width:${pct}%;background:${bot.color}"></div></div>
    <div class="small"><b>${capacity}</b> / ${START_CAPACITY} capacity left this playing</div>
    <div class="bid">${bid === null || bid === undefined ? '<span class="mut">bid: —</span>'
      : bid === 'pass' ? '<span class="mut">passes</span>' : `bid <span style="color:${bot.color}">${bid}</span>`}</div>
  </div>`;
}

function duelView(log, cursor, opts) {
  const steps = duelSteps(log);
  const botA = BOT_BY_ID[log.bots[0]]; const botB = BOT_BY_ID[log.bots[1]];
  const cur = cursor > 0 ? steps[cursor - 1] : null;
  const next = cursor < 60 ? steps[cursor] : null;
  const shown = cur ?? next;
  const legNo = shown ? shown.legNo : 2;
  const seatA = legNo === 1 ? 'Seat 1 (left)' : 'Seat 2 (right seat, shown left)';
  const seatB = legNo === 1 ? 'Seat 2' : 'Seat 1 (tie priority this playing)';
  const scoreA = cur ? cur.totalA : 0; const scoreB = cur ? cur.totalB : 0;
  const capA = cur && cur.legNo === legNo ? cur.capA : START_CAPACITY;
  const capB = cur && cur.legNo === legNo ? cur.capB : START_CAPACITY;
  const chips = steps.map((s, i) => `<div class="chip ${s.winnerBot === 0 ? 'wa' : s.winnerBot === 1 ? 'wb' : ''} ${i === cursor - 1 ? 'cur' : ''}" data-step="${i + 1}" title="Leg ${s.legNo} order ${s.index + 1}">${s.index + 1}</div>`).join('');
  const finished = cursor >= 60;
  const verdict = finished
    ? (log.winner === 'draw' ? `Draw, ${log.totals[0]}–${log.totals[1]} after both playings.`
      : `${esc(BOT_BY_ID[log.winner].name)} wins the duel ${Math.max(...log.totals)}–${Math.min(...log.totals)}.`)
    : cur ? esc(cur.reason)
      : 'Sealed bids are hidden until both bots have bid. Press Play or Step.';
  return `
  <div class="seedhash card" style="padding:10px 16px;margin-bottom:14px">
    <div><div class="k">SEED</div><div class="v">${log.seed}</div></div>
    <div><div class="k">DUEL-LOG HASH</div><div class="v mono">#${log.hash}</div></div>
    <div><div class="k">PLAYING</div><div class="v">${legNo} / 2</div></div>
    <div><div class="k">ORDER</div><div class="v">${shown ? shown.index + 1 : 30} / 30</div></div>
  </div>
  <div class="row">
    ${botCard(botA, seatA, scoreA, capA, cur ? (cur.bidA ?? 'pass') : null, finished && log.winner === botA.id)}
    <div class="card order" style="flex:0 1 330px">
      <div class="no">DELIVERY ORDER ${shown ? shown.index + 1 : '—'} · PLAYING ${legNo}${legNo === 2 ? ' (seats swapped)' : ''}</div>
      <div class="size">${shown ? shown.size : '–'}<span class="units"> ${shown ? '▦'.repeat(shown.size) : ''}</span></div>
      <div>capacity units needed</div>
      <div class="ceil">price ceiling <b>${shown ? shown.ceiling : '–'}</b> · cost ${shown ? shown.cost : '–'} (3/unit)</div>
      <div class="mut small" style="margin-top:8px">Lowest valid bid wins · bid must beat cost, fit the ceiling and the capacity left · winner earns bid − cost</div>
    </div>
    ${botCard(botB, seatB, scoreB, capB, cur ? (cur.bidB ?? 'pass') : null, finished && log.winner === botB.id)}
  </div>
  <div class="verdict">${verdict}</div>
  ${opts.controls}
  <div class="card"><label>All 60 orders — playing 1 then playing 2 (seats swapped) · click any order to jump</label>
    <div class="hist">${chips}</div>
    <div class="small mut" style="margin-top:8px"><span style="color:${botA.color}">■</span> ${esc(botA.name)} won ·
    <span style="color:${botB.color}">■</span> ${esc(botB.name)} won · grey = nobody / not yet played</div></div>`;
}

function renderArena() {
  const s = state.arena;
  const log = runDuel(s.seed, BOT_BY_ID[s.a], BOT_BY_ID[s.b]);
  app.innerHTML = `
  <div class="card" style="margin-bottom:14px"><div class="row" style="align-items:end">
    <div><label>Bot A</label><br><select id="aSel">${botOptions(s.a)}</select></div>
    <div><label>Bot B</label><br><select id="bSel">${botOptions(s.b)}</select></div>
    <div><label>Seed</label><br><input id="seedIn" type="number" value="${s.seed}" style="width:130px"></div>
    <button class="act" id="newDuel">New duel</button>
    <div class="grow mut small">${esc(BOT_BY_ID[s.a].blurb)}<br>${esc(BOT_BY_ID[s.b].blurb)}</div>
  </div></div>
  ${duelView(log, s.cursor, { controls: `<div class="controls">
    <button class="ghost" id="back" ${s.cursor === 0 ? 'disabled' : ''}>◀ Step back</button>
    <button class="act" id="play">${s.playing ? '❚❚ Pause' : '▶ Play'}</button>
    <button class="ghost" id="fwd" ${s.cursor >= 60 ? 'disabled' : ''}>Step forward ▶</button>
    <input type="range" id="scrub" min="0" max="60" value="${s.cursor}">
    <span class="pill">${s.cursor} / 60 orders revealed</span></div>` })}`;
  const rerender = () => renderArena();
  document.getElementById('newDuel').onclick = () => {
    s.a = document.getElementById('aSel').value; s.b = document.getElementById('bSel').value;
    s.seed = Number(document.getElementById('seedIn').value) || 0; s.cursor = 0; stopPlay(); rerender();
  };
  document.getElementById('fwd').onclick = () => { s.cursor = Math.min(60, s.cursor + 1); rerender(); };
  document.getElementById('back').onclick = () => { s.cursor = Math.max(0, s.cursor - 1); rerender(); };
  document.getElementById('scrub').oninput = (e) => { s.cursor = Number(e.target.value); rerender(); };
  document.getElementById('play').onclick = () => {
    if (s.playing) { stopPlay(); rerender(); return; }
    if (s.cursor >= 60) s.cursor = 0;
    s.playing = true;
    s.timer = setInterval(() => {
      s.cursor++;
      if (s.cursor >= 60) stopPlay();
      if (state.tab === 'arena') rerender(); else stopPlay();
    }, 650);
    rerender();
  };
  app.querySelectorAll('[data-step]').forEach((el) => { el.onclick = () => { s.cursor = Number(el.dataset.step); rerender(); }; });
}
function stopPlay() { const s = state.arena; s.playing = false; if (s.timer) clearInterval(s.timer); s.timer = null; }

function renderReplay() {
  const s = state.replay;
  const log = s.imported ?? runDuel(s.seed, BOT_BY_ID[s.a], BOT_BY_ID[s.b]);
  const recomputed = runDuel(log.seed, BOT_BY_ID[log.bots[0]] ?? sprintBot, BOT_BY_ID[log.bots[1]] ?? margeBot);
  const deterministic = recomputed.hash === log.hash;
  app.innerHTML = `
  <div class="card" style="margin-bottom:14px"><div class="row" style="align-items:end">
    <div><label>Bot A</label><br><select id="aSel">${botOptions(s.a)}</select></div>
    <div><label>Bot B</label><br><select id="bSel">${botOptions(s.b)}</select></div>
    <div><label>Seed of finished duel</label><br><input id="seedIn" type="number" value="${s.seed}" style="width:130px"></div>
    <button class="act" id="openReplay">Open replay</button>
    <div class="grow"><span class="pill">${deterministic ? `✓ deterministic: seed ${log.seed} rebuilds log #${log.hash} exactly` : 'imported log (bots not built in)'}</span>
    ${s.note ? `<div class="small" style="margin-top:6px">${esc(s.note)}</div>` : ''}</div>
  </div></div>
  ${duelView(log, s.cursor, { controls: `<div class="controls">
    <button class="ghost" id="back" ${s.cursor === 0 ? 'disabled' : ''}>◀ Previous order</button>
    <input type="range" id="scrub" min="0" max="60" value="${s.cursor}">
    <button class="ghost" id="fwd" ${s.cursor >= 60 ? 'disabled' : ''}>Next order ▶</button>
    <span class="pill">why: see verdict line above</span></div>` })}`;
  document.getElementById('openReplay').onclick = () => {
    s.a = document.getElementById('aSel').value; s.b = document.getElementById('bSel').value;
    s.seed = Number(document.getElementById('seedIn').value) || 0; s.imported = null; s.note = ''; s.cursor = 60;
    renderReplay();
  };
  document.getElementById('fwd').onclick = () => { s.cursor = Math.min(60, s.cursor + 1); renderReplay(); };
  document.getElementById('back').onclick = () => { s.cursor = Math.max(0, s.cursor - 1); renderReplay(); };
  document.getElementById('scrub').oninput = (e) => { s.cursor = Number(e.target.value); renderReplay(); };
  app.querySelectorAll('[data-step]').forEach((el) => { el.onclick = () => { s.cursor = Number(el.dataset.step); renderReplay(); }; });
}

function renderBoard() {
  const { rows } = runRoundRobin(ALL_BOTS);
  const champ = rows[0];
  app.innerHTML = `<div class="card">
    <h2>Leaderboard — round-robin, every pair, both seat orders</h2>
    <p class="mut">${ALL_BOTS.length} built-in bots · ${LEAGUE_SEEDS.length} fixed seeds per pairing · each duel plays the
    30 orders twice with seats swapped · 3 league points per win, 1 per draw · fully deterministic, same table every visit.</p>
    <p style="font-size:22px">🏆 <b style="color:${champ.bot.color}">${esc(champ.bot.name)}</b> leads with
    <b>${champ.points}</b> points, ${champ.wins}W–${champ.draws}D–${champ.losses}L, average score ${champ.avgScore.toFixed(1)}.</p>
    <table><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score</th><th>Score diff</th></tr>
    ${rows.map((r, i) => `<tr class="${i === 0 ? 'hl' : ''}"><td>${i + 1}</td>
      <td style="color:${r.bot.color};font-size:19px">${esc(r.bot.name)}</td><td>${r.played}</td>
      <td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td style="font-size:20px">${r.points}</td>
      <td>${r.avgScore.toFixed(1)}</td><td>${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}
    </table>
    <h3>The bots</h3>
    ${ALL_BOTS.map((b) => `<p><b style="color:${b.color}">${esc(b.name)}</b> — ${esc(b.blurb)}</p>`).join('')}
  </div>`;
}

function renderCompare() {
  const opponents = [sprintBot, margeBot, zufallFixBot];
  const c = compareBotVersions(taktikV1Bot, taktikV2Bot, opponents);
  const top = c.changedOrders.slice(0, 12);
  app.innerHTML = `<div class="card">
    <h2>Version comparison — ${esc(c.botX.name)} (X) vs ${esc(c.botY.name)} (Y)</h2>
    <p class="mut">Same three opponents (${opponents.map((o) => esc(o.name)).join(', ')}), same ${COMPARE_SEEDS.length} seeds
    (${COMPARE_SEEDS.join(', ')}), ${c.duelsEach} duels each. Only the bot version changes.</p>
    <div class="row">
      <div class="card botcard grow" style="border-top:6px solid ${c.botX.color}"><div class="botname" style="color:${c.botX.color}">${esc(c.botX.name)}</div>
        <div class="bigscore">${c.totalX}</div><div class="mut">total points · ${c.winsX} duel wins</div></div>
      <div class="card botcard" style="flex:0 1 260px"><div class="seat">DIFFERENCE Y − X</div>
        <div class="bigscore ${c.diff >= 0 ? 'diff-pos' : 'diff-neg'}">${c.diff >= 0 ? '+' : ''}${c.diff}</div>
        <div class="mut">${c.changedOrders.length} orders changed result</div></div>
      <div class="card botcard grow" style="border-top:6px solid ${c.botY.color}"><div class="botname" style="color:${c.botY.color}">${esc(c.botY.name)}</div>
        <div class="bigscore">${c.totalY}</div><div class="mut">total points · ${c.winsY} duel wins</div></div>
    </div>
    <h3>Per opponent (identical seeds)</h3>
    <table><tr><th>Opponent</th><th>X scored</th><th>Y scored</th><th>Diff</th><th>Opponent vs X</th><th>Opponent vs Y</th></tr>
    ${c.perOpponent.map((p) => `<tr><td style="color:${p.opponent.color}">${esc(p.opponent.name)}</td>
      <td>${p.scoreX}</td><td>${p.scoreY}</td><td class="${p.diff >= 0 ? 'diff-pos' : 'diff-neg'}">${p.diff >= 0 ? '+' : ''}${p.diff}</td>
      <td>${p.oppVsX}</td><td>${p.oppVsY}</td></tr>`).join('')}</table>
    <h3>Orders where the result changed (biggest swings first)</h3>
    <table><tr><th>Opponent</th><th>Seed</th><th>Playing</th><th>Order</th><th>Size / ceiling</th><th>X bid → result</th><th>Y bid → result</th><th>Δ profit</th></tr>
    ${top.map((o) => `<tr><td>${esc(o.opponent)}</td><td>${o.seed}</td><td>${o.leg}</td><td>${o.order}</td>
      <td>${o.size} / ${o.ceiling}</td><td>${o.bidX ?? 'pass'} → ${esc(o.resultX)}</td>
      <td>${o.bidY ?? 'pass'} → ${esc(o.resultY)}</td>
      <td class="${o.delta >= 0 ? 'diff-pos' : 'diff-neg'}">${o.delta >= 0 ? '+' : ''}${o.delta}</td></tr>`).join('')}
    </table></div>`;
}

function renderDev() {
  const s = state.arena;
  const log = runDuel(s.seed, BOT_BY_ID[s.a], BOT_BY_ID[s.b]);
  app.innerHTML = `<div class="row">
   <div class="card grow" style="flex-basis:520px">
    <h2>Developer — the bot interface</h2>
    <p>A bot is a JavaScript object with a <span class="mono">bid(state)</span> function. It receives only the
    visible state and returns an integer bid, or <span class="mono">null</span> to pass. Bids are sealed:
    neither bot sees the other's bid before both are in.</p>
    <pre>// game/src/bots.js — add your bot here, then list it in ALL_BOTS
export const myBot = {
  id: 'my-bot', name: 'MyBot', color: '#7aa2ff',
  blurb: 'What it does, in one line.',
  bid(state) {
    // state: { seed, leg, seat, orderIndex, ordersLeft,
    //          size, ceiling, cost, capacityLeft,
    //          myScore, history: [{size, ceiling, bids, winnerSeat}] }
    if (state.capacityLeft &lt; state.size) return null; // pass
    return state.cost + 2; // integer, above cost, at most ceiling
  },
};</pre>
    <p class="small mut">Valid bid: integer, above cost (3 × size), at most the ceiling, capacity enough.
    Lowest valid bid wins; equal bids go to Seat 1. Winner spends the capacity, earns bid − cost.
    Keep bots deterministic — seed any randomness from <span class="mono">state.seed</span> like Zufall-fix does —
    so replays and log hashes stay exact.</p>
    <h3>Built-in bots</h3>
    ${[...ALL_BOTS, taktikV1Bot].map((b) => `<p><b style="color:${b.color}">${esc(b.name)}</b> <span class="mono mut">${b.id}</span> — ${esc(b.blurb)}</p>`).join('')}
   </div>
   <div class="card grow" style="flex-basis:420px">
    <h2>Duel log — JSON export / import</h2>
    <label>Export: current arena duel (seed ${log.seed}, hash #${log.hash})</label>
    <textarea id="exportBox" readonly>${esc(exportDuelLogJson(log))}</textarea>
    <div class="controls" style="justify-content:flex-start">
      <button class="act" id="download">Download duel-log.json</button>
      <button class="ghost" id="copy">Copy JSON</button></div>
    <label>Import: paste a full duel log, it opens in Replay</label>
    <textarea id="importBox" placeholder='{"game":"botarena","seed":42,...}'></textarea>
    <div class="controls" style="justify-content:flex-start">
      <button class="act" id="doImport">Import &amp; open replay</button>
      <span id="importMsg" class="small"></span></div>
    <p class="small mut">Import verifies the log hash against its contents; a tampered or truncated log is refused.</p>
   </div></div>`;
  document.getElementById('download').onclick = () => {
    const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `botarena-duel-seed${log.seed}-${log.hash}.json`; a.click();
    URL.revokeObjectURL(a.href);
  };
  document.getElementById('copy').onclick = () => navigator.clipboard?.writeText(exportDuelLogJson(log));
  document.getElementById('doImport').onclick = () => {
    const msg = document.getElementById('importMsg');
    try {
      const imported = importDuelLogJson(document.getElementById('importBox').value);
      state.replay.imported = imported; state.replay.cursor = 60;
      state.replay.note = `Imported log verified: hash #${imported.hash} matches its contents.`;
      switchTab('replay');
    } catch (err) { msg.textContent = `✗ ${err.message}`; }
  };
}

const RENDER = { arena: renderArena, replay: renderReplay, board: renderBoard, compare: renderCompare, dev: renderDev };
function switchTab(tab) {
  state.tab = tab; stopPlay();
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  RENDER[tab]();
}
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });

// Screenshot presets (?shot=arena|replay|board|compare&seed=42): real app states.
const shot = params.get('shot');
if (shot) {
  const seed = Number(params.get('seed')) || 49;
  state.arena.seed = seed; state.replay.seed = seed;
  if (shot === 'arena') { state.arena.cursor = 11; switchTab('arena'); }
  else if (shot === 'replay') { state.replay.cursor = 50; switchTab('replay'); }
  else if (shot === 'board') switchTab('board');
  else if (shot === 'compare') switchTab('compare');
  else switchTab('arena');
} else {
  switchTab('arena');
}
