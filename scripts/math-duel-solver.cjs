'use strict';
// Exact solver for Math Duel (CLASSIC rules).
//
// Usage:
//   node scripts/math-duel-solver.cjs [--threads N] [--stop-layer R] [--validate K] [--save FILE]
//
// Rules modelled (same as math-duel/ai-worker.js and strong-engine.js):
// - The side to move plays 2-4 hand cards whose equation hits 1-2 centre cards, takes those centre cards,
//   and the played cards join the centre. If the centre then holds more than 2 cards the mover keeps 2 and
//   the rest leave the game.
// - The mover wins at once when their new hand holds no card of their own colour.
// - A side with no legal move (including a hand of fewer than 2 cards) loses.
// - Cards 6 and 9 can each be read as 6 or 9 (shared/equation-witness.js), so they are interchangeable.
//
// Method:
// - Every state is stored from the mover's point of view ("me" owns the colour in bits 0-8), so a white-to-move
//   state is the colour mirror of a black-to-move one: one table covers both sides.
// - After the opening the centre always holds exactly 2 cards; each other card is in my hand, the opponent's
//   hand, or removed. Index = centre pair (153) x base-3 digits of the other 16 cards = 6.59e9 states, 2 bits each.
// - A move removes |played| - |taken| cards, never returns any, so states form layers by cards removed.
//   Layers are solved from the most removed (endgame) back to 0. Only 2-for-2 moves stay inside a layer;
//   those cycles are settled by iterating the layer to a fixpoint, and whatever stays open is a draw.
// - Swapping the 6 and 9 of one colour leaves the game unchanged, so only the smallest-index variant of
//   each state is solved; lookups canonicalise.
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const path = require('path');
const fs = require('fs');
const os = require('os');

const MY = 0x1FF;
const WIN = 1, LOSS = 2, DRAW = 3; // from the point of view of the side to move; 0 = not yet known
const POW3 = [1, 3, 9, 27, 81, 243, 729, 2187, 6561];
const P16 = 43046721; // 3^16

// ---- indexing -------------------------------------------------------------------------------------------
const pairA = [], pairB = [];
const pairOf = new Int16Array(1 << 18).fill(-1);
for (let a = 0; a < 18; a++) for (let b = a + 1; b < 18; b++) { pairOf[(1 << a) | (1 << b)] = pairA.length; pairA.push(a); pairB.push(b); }
const NP = pairA.length; // 153
const OTHERS = [];
const TLO = new Float64Array(NP * 512), THI = new Float64Array(NP * 512);
for (let p = 0; p < NP; p++) {
  const others = [];
  for (let i = 0; i < 18; i++) if (i !== pairA[p] && i !== pairB[p]) others.push(i);
  OTHERS.push(others);
  const w = new Float64Array(18);
  others.forEach((card, rank) => { w[card] = 3 ** rank; });
  for (let x = 0; x < 512; x++) {
    let lo = 0, hi = 0;
    for (let i = 0; i < 9; i++) if ((x >> i) & 1) { lo += w[i]; hi += w[i + 9]; }
    TLO[p * 512 + x] = lo; THI[p * 512 + x] = hi;
  }
}
const N = NP * P16;
const BYTES = Math.ceil(N / 4);

function rawIndex(me, opp, C) {
  const p = pairOf[C], o = p * 512;
  return p * P16 + TLO[o + (me & 511)] + THI[o + (me >>> 9)] + 2 * (TLO[o + (opp & 511)] + THI[o + (opp >>> 9)]);
}
const swapBits = (m, a, b) => ((((m >> a) ^ (m >> b)) & 1) ? m ^ ((1 << a) | (1 << b)) : m);
const differ = (me, opp, C, a, b) => (((me >> a) ^ (me >> b)) | ((opp >> a) ^ (opp >> b)) | ((C >> a) ^ (C >> b))) & 1;
function canonIndex(me, opp, C) {
  let best = rawIndex(me, opp, C);
  const d1 = differ(me, opp, C, 5, 8), d2 = differ(me, opp, C, 14, 17);
  if (d1) { const v = rawIndex(swapBits(me, 5, 8), swapBits(opp, 5, 8), swapBits(C, 5, 8)); if (v < best) best = v; }
  if (d2) { const v = rawIndex(swapBits(me, 14, 17), swapBits(opp, 14, 17), swapBits(C, 14, 17)); if (v < best) best = v; }
  if (d1 && d2) {
    const v = rawIndex(swapBits(swapBits(me, 5, 8), 14, 17), swapBits(swapBits(opp, 5, 8), 14, 17), swapBits(swapBits(C, 5, 8), 14, 17));
    if (v < best) best = v;
  }
  return best;
}
const mirror = m => ((m & MY) << 9) | (m >>> 9);
const popcnt = x => { x -= (x >> 1) & 0x55555555; x = (x & 0x33333333) + ((x >> 2) & 0x33333333); return (((x + (x >> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; };
const bitIndex = b => 31 - Math.clz32(b);

// all r-subsets of the 16 non-centre positions, as 16-bit masks
const COMBOS = Array.from({ length: 17 }, () => []);
for (let m = 0; m < 1 << 16; m++) COMBOS[popcnt(m)].push(m);

// ---- shared per-thread machinery ------------------------------------------------------------------------
function createSolver(u8, checkEquation) {
  const getV = idx => { const q = Math.floor(idx / 4); return (u8[q] >> ((idx - q * 4) * 2)) & 3; };
  const setV = (idx, v) => { const q = Math.floor(idx / 4); Atomics.or(u8, q, v << ((idx - q * 4) * 2)); };

  const OPS = ['+', '-', '*', '/'];
  const CARDS = Array.from({ length: 18 }, (_, i) => ({ id: (i < 9 ? 'b' : 'w') + (i % 9 + 1), val: i % 9 + 1, color: i < 9 ? 'b' : 'w' }));
  const maskCards = m => { const out = []; while (m) { const b = m & -m; out.push(CARDS[bitIndex(b)]); m ^= b; } return out; };
  const tid = new Int16Array(19683).fill(-1); let tidCount = 0;
  const table = new Int8Array(19683 * 54); // 0 unknown, 1 valid, 2 invalid; keyed by card values only
  function valid(hk, tk, h, t) {
    let id = tid[tk]; if (id < 0) id = tid[tk] = tidCount++;
    const k = hk * 54 + id; let v = table[k];
    if (v === 0) {
      v = 2; const hc = maskCards(h), tc = maskCards(t);
      for (const op of OPS) if (checkEquation(hc, op, tc).success) { v = 1; break; }
      table[k] = v;
    }
    return v === 1;
  }

  const hc = new Int32Array(18), hkv = new Int32Array(18);
  const T = new Int32Array(3), TK = new Int32Array(3), TS = new Int32Array(3);
  const tcBits = new Int32Array(6);

  // State of the evaluate() call in progress, shared with tryMove() so no closure is built per state.
  let sMe = 0, sC = 0, sCentre = 2, sNextMe = 0, nt = 0, hasMove = false, sawDraw = false, sawUnknown = false;
  // Plays hand subset h against each target; true if one of them wins for the mover.
  function tryMove(h, hkey, hsize) {
    for (let ti = 0; ti < nt; ti++) {
      const t = T[ti];
      if (!valid(hkey, TK[ti], h, t)) continue;
      hasMove = true;
      const nH = (sMe & ~h) | t;
      if ((nH & MY) === 0) return true;
      const nextOpp = mirror(nH);
      const tc = (sC & ~t) | h;
      if (sCentre - TS[ti] + hsize === 2) {
        const v = getV(canonIndex(sNextMe, nextOpp, mirror(tc)));
        if (v === LOSS) return true; if (v === DRAW) sawDraw = true; else if (v === 0) sawUnknown = true;
      } else {
        let k = 0; for (let m = tc; m; m &= m - 1) tcBits[k++] = m & -m;
        for (let x = 0; x < k; x++) for (let y = x + 1; y < k; y++) {
          const v = getV(canonIndex(sNextMe, nextOpp, mirror(tcBits[x] | tcBits[y])));
          if (v === LOSS) return true; if (v === DRAW) sawDraw = true; else if (v === 0) sawUnknown = true;
        }
      }
    }
    return false;
  }

  // Value of a state for the side to move, given successor values; 0 if it depends on unsettled same-layer states.
  function evaluate(me, opp, C) {
    let n = 0;
    for (let m = me; m; m &= m - 1) { const b = m & -m; hc[n] = b; hkv[n] = POW3[bitIndex(b) % 9]; n++; }
    if (n < 2) return LOSS;
    const c1 = C & -C, c2 = C ^ c1;
    if (c2) {
      T[0] = c1; TK[0] = POW3[bitIndex(c1) % 9]; TS[0] = 1;
      T[1] = c2; TK[1] = POW3[bitIndex(c2) % 9]; TS[1] = 1;
      T[2] = C; TK[2] = TK[0] + TK[1]; TS[2] = 2; nt = 3; sCentre = 2;
    } else { T[0] = c1; TK[0] = POW3[bitIndex(c1) % 9]; TS[0] = 1; nt = 1; sCentre = 1; } // opening: one centre card
    sMe = me; sC = C; sNextMe = mirror(opp);
    hasMove = false; sawDraw = false; sawUnknown = false;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const h2 = hc[a] | hc[b], k2 = hkv[a] + hkv[b];
      if (tryMove(h2, k2, 2)) return WIN;
      for (let c = b + 1; c < n; c++) {
        const h3 = h2 | hc[c], k3 = k2 + hkv[c];
        if (tryMove(h3, k3, 3)) return WIN;
        for (let d = c + 1; d < n; d++) if (tryMove(h3 | hc[d], k3 + hkv[d], 4)) return WIN;
      }
    }
    if (!hasMove) return LOSS;
    if (sawUnknown) return 0;
    return sawDraw ? DRAW : LOSS;
  }

  // Winning first moves from an opening (centre = one white card), for the report.
  function openingMoves(me, opp, C) {
    const out = [];
    let n = 0;
    for (let m = me; m; m &= m - 1) { const b = m & -m; hc[n] = b; hkv[n] = POW3[bitIndex(b) % 9]; n++; }
    const tk = POW3[bitIndex(C) % 9], nextMe = mirror(opp);
    const consider = (h, hkey, hsize) => {
      if (!valid(hkey, tk, h, C)) return;
      const nH = (me & ~h) | C, nextOpp = mirror(nH);
      let k = 0; for (let m = h; m; m &= m - 1) tcBits[k++] = m & -m;
      const keeps = hsize === 2 ? [h] : [];
      for (let x = 0; x < k && hsize > 2; x++) for (let y = x + 1; y < k; y++) keeps.push(tcBits[x] | tcBits[y]);
      for (const keep of keeps) out.push({ h, keep, v: getV(canonIndex(nextMe, nextOpp, mirror(keep))) });
    };
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const h2 = hc[a] | hc[b], k2 = hkv[a] + hkv[b]; consider(h2, k2, 2);
      for (let c = b + 1; c < n; c++) {
        const h3 = h2 | hc[c], k3 = k2 + hkv[c]; consider(h3, k3, 3);
        for (let d = c + 1; d < n; d++) consider(h3 | hc[d], k3 + hkv[d], 4);
      }
    }
    return out;
  }

  // Solve (mode 'solve') or close as draws (mode 'draw') one unit = (centre pair, removed set) of layer r.
  function runUnit(r, unit, mode, stats) {
    const combos = COMBOS[r];
    const p = Math.floor(unit / combos.length), removed = combos[unit % combos.length];
    const others = OTHERS[p], C = (1 << pairA[p]) | (1 << pairB[p]);
    const L = [];
    for (let j = 0; j < 16; j++) if (!((removed >> j) & 1)) L.push(1 << others[j]);
    const m = L.length, all = L.reduce((s, b) => s | b, 0);
    for (let x = 0; x < 1 << m; x++) {
      let me = 0;
      for (let j = 0; j < m; j++) if ((x >> j) & 1) me |= L[j];
      const opp = all & ~me;
      const idx = rawIndex(me, opp, C);
      if (canonIndex(me, opp, C) !== idx) continue;
      if (getV(idx) !== 0) continue;
      if (mode === 'draw') { setV(idx, DRAW); stats[DRAW]++; continue; }
      const v = evaluate(me, opp, C);
      stats[v]++;
      if (v) setV(idx, v);
    }
  }

  return { getV, setV, evaluate, openingMoves, runUnit, canonIndex, rawIndex };
}

function loadEquation() {
  globalThis.self = globalThis;
  require(path.join(__dirname, '..', 'shared', 'equation-witness.js'));
  return globalThis.MathDuelEquation.checkEquation;
}

// ---- worker ---------------------------------------------------------------------------------------------
if (!isMainThread) {
  const { sab, ctrSab } = workerData;
  const solver = createSolver(new Uint8Array(sab), loadEquation());
  const ctr = new Int32Array(ctrSab);
  parentPort.on('message', ({ r, mode, units }) => {
    const stats = [0, 0, 0, 0];
    for (;;) {
      const u = Atomics.add(ctr, 0, 1);
      if (u >= units) break;
      solver.runUnit(r, u, mode, stats);
    }
    parentPort.postMessage(stats);
  });
  return;
}

// ---- library use: require('./math-duel-solver.cjs').openTable(file) -> { value(B, W, C, turn) } ---------
// value() answers for the side to move in absolute colours (turn 0 = black): 'win' | 'loss' | 'draw'.
function openTable(file) {
  const buf = new Uint8Array(new SharedArrayBuffer(BYTES));
  const fd = fs.openSync(file, 'r'); let off = 0;
  while (off < BYTES) off += fs.readSync(fd, buf, off, Math.min(1 << 30, BYTES - off), off);
  fs.closeSync(fd);
  const s = createSolver(buf, loadEquation());
  const NAMES = ['unknown', 'win', 'loss', 'draw'];
  return {
    // centre must hold exactly 2 cards (any position after the first move)
    value(B, W, C, turn) {
      const me = turn ? mirror(W) : B, opp = turn ? mirror(B) : W, c = turn ? mirror(C) : C;
      return NAMES[s.getV(s.canonIndex(me, opp, c))];
    },
  };
}
module.exports = { openTable };

// ---- main -----------------------------------------------------------------------------------------------
if (require.main === module) {
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const threads = +opt('--threads', Math.max(1, os.cpus().length - 1));
const stopLayer = +opt('--stop-layer', 0);
const validateCount = +opt('--validate', 0);
const saveFile = opt('--save', null);
const loadFile = opt('--load', null);

const sab = new SharedArrayBuffer(BYTES);
const u8 = new Uint8Array(sab);
const ctrSab = new SharedArrayBuffer(4);
const ctr = new Int32Array(ctrSab);
const checkEquation = loadEquation();
const solver = createSolver(u8, checkEquation);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function runPass(workers, r, mode) {
  const units = NP * COMBOS[r].length;
  Atomics.store(ctr, 0, 0);
  return Promise.all(workers.map(w => new Promise(resolve => { w.once('message', resolve); w.postMessage({ r, mode, units }); })))
    .then(all => all.reduce((s, x) => s.map((v, i) => v + x[i]), [0, 0, 0, 0]));
}

async function solveAll() {
  const workers = Array.from({ length: threads }, () => new Worker(__filename, { workerData: { sab, ctrSab } }));
  const t0 = Date.now();
  const summary = [];
  for (let r = 16; r >= stopLayer; r--) {
    const tl = Date.now();
    const total = [0, 0, 0, 0]; let passes = 0;
    for (;;) {
      const s = await runPass(workers, r, 'solve'); passes++;
      for (let i = 1; i < 4; i++) total[i] += s[i];
      if (s[0] === 0 || s[1] + s[2] + s[3] === 0) break; // nothing open, or no progress
    }
    const d = await runPass(workers, r, 'draw');
    total[DRAW] += d[DRAW];
    const row = { layer: r, win: total[WIN], loss: total[LOSS], draw: total[DRAW], passes, sec: Math.round((Date.now() - tl) / 1000) };
    summary.push(row);
    log(JSON.stringify(row));
  }
  workers.forEach(w => w.terminate());
  log(`solved layers 16..${stopLayer} in ${Math.round((Date.now() - t0) / 1000)} s (canonical states; win/loss/draw for the side to move)`);
  return summary;
}

function reportOpenings() {
  const name = m => solver_cards(m);
  const results = [];
  for (let k = 1; k <= 9; k++) {
    const cBit = 1 << (9 + k - 1);
    const me = MY, opp = (MY << 9) & ~cBit;
    const moves = solver.openingMoves(me, opp, cBit);
    const wins = moves.filter(m => m.v === LOSS);
    const draws = moves.filter(m => m.v === DRAW);
    const value = wins.length ? 'BLACK WINS' : draws.length ? 'DRAW' : 'WHITE WINS';
    results.push({ whiteStartCard: 'w' + k, value, blackFirstMoves: moves.length, winningForBlack: wins.length, drawing: draws.length,
      examples: wins.slice(0, 5).map(m => `${name(m.h)} -> w${k}${m.keep !== m.h ? ' keep ' + name(m.keep) : ''}`) });
  }
  return results;
}
function solver_cards(m) { const out = []; for (let i = 0; i < 18; i++) if ((m >> i) & 1) out.push((i < 9 ? 'b' : 'w') + (i % 9 + 1)); return out.join('+'); }

function validate(count) {
  // Compare with strong-engine.js: any win/loss it proves must match the table (draws are never proven by it).
  globalThis.self = globalThis;
  const S = require(path.join(__dirname, '..', 'math-duel', 'strong-engine.js'));
  const engine = S.create(checkEquation);
  let seed = 12345; const rnd = () => { seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return seed / 4294967296; };
  const tally = { checked: 0, agree: 0, mismatch: 0, engineUnproven: 0, byValue: { win: 0, loss: 0, draw: 0 } };
  const mismatches = [];
  while (tally.checked < count) {
    const p = Math.floor(rnd() * NP), C = (1 << pairA[p]) | (1 << pairB[p]);
    const r = stopLayer + Math.floor(rnd() * (17 - stopLayer));
    const others = OTHERS[p].slice().sort(() => rnd() - 0.5);
    let me = 0, opp = 0;
    others.slice(r).forEach(c => { if (rnd() < 0.5) me |= 1 << c; else opp |= 1 << c; });
    const v = solver.getV(solver.canonIndex(me, opp, C));
    if (v === 0) throw new Error('unsolved state in a solved layer');
    tally.checked++;
    tally.byValue[v === WIN ? 'win' : v === LOSS ? 'loss' : 'draw']++;
    const res = engine.choose(me, opp, C, 0, { timeMs: 200, maxDepth: 40 });
    const proven = !res ? LOSS : res.score > S.MATE - 1000 ? WIN : res.score < -S.MATE + 1000 ? LOSS : 0;
    if (!proven) { tally.engineUnproven++; continue; }
    if (proven === v) tally.agree++; else { tally.mismatch++; if (mismatches.length < 5) mismatches.push({ me: solver_cards(me), opp: solver_cards(opp), C: solver_cards(C), table: v, engine: proven }); }
  }
  return { ...tally, mismatches };
}

(async () => {
  log(`states ${N} (canonical ~${(N / 4 / 1e9).toFixed(2)}e9), table ${(BYTES / 1e9).toFixed(2)} GB, threads ${threads}`);
  let summary = null;
  if (loadFile) { const fd = fs.openSync(loadFile, 'r'); let off = 0; while (off < BYTES) off += fs.readSync(fd, u8, off, Math.min(1 << 30, BYTES - off), off); fs.closeSync(fd); log('loaded', loadFile); }
  else summary = await solveAll();
  if (validateCount) log('validation', JSON.stringify(validate(validateCount)));
  if (stopLayer === 0) log('openings', JSON.stringify(reportOpenings(), null, 1));
  if (saveFile) {
    const fd = fs.openSync(saveFile, 'w'); let off = 0;
    while (off < BYTES) off += fs.writeSync(fd, u8, off, Math.min(1 << 30, BYTES - off));
    fs.closeSync(fd); log('saved', saveFile);
  }
  if (summary) log('layers', JSON.stringify(summary));
})();
}
