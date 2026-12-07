const __workerVersion = new URL(self.location.href).searchParams.get('v') || 'dev';
importScripts(`ai-race2-strategy.js?v=${encodeURIComponent(__workerVersion)}`);
importScripts(`../shared/equation-witness.js?v=${encodeURIComponent(__workerVersion)}`);
importScripts(`strong-engine.js?v=${encodeURIComponent(__workerVersion)}`);

const checkEquation = MathDuelEquation.checkEquation;

// Grandmaster and master modes (CLASSIC): bitboard search from strong-engine.js. Returns one of `allMoves`, or null to fall back.
let strongEngine = null;
// Small per-session randomness in near-equal positions, so the AI cannot be beaten by replaying one memorised line.
const strongNoiseSeed = (Math.random() * 0x7fffffff) | 0;
function pickStrongMove(aiHand, opponentHand, centerCards, aiColor, budgetMs, searchOptions = {}) {
  if (!strongEngine) strongEngine = MathDuelStrong.create(checkEquation);
  const toMask = cards => cards.reduce((m, c) => m | (1 << MathDuelStrong.cardIndex(c)), 0);
  const aiMask = toMask(aiHand), oppMask = toMask(opponentHand), centerMask = toMask(centerCards);
  const turn = aiColor === 'w' ? 1 : 0;
  const result = strongEngine.choose(turn ? oppMask : aiMask, turn ? aiMask : oppMask, centerMask, turn, {
    timeMs: Math.max(300, budgetMs - 350), // leave room for building the reply below
    noiseAmp: 5,
    noiseSeed: strongNoiseSeed,
    ...searchOptions,
  });
  if (!result) return null;
  const allMoves = generateValidMoves(aiHand, centerCards, Infinity);
  const move = allMoves.find(m => toMask(m.hand) === result.h && toMask(m.center) === result.t
    && (m.discard.length === 0 || toMask(m.discard) === result.keep)) || null;
  return move ? { ...move, forecast: strongForecast(result.score) } : null;
}

// Master = a weaker strong-engine player, tuned separately per colour by simulated matches (black moves first and
// holds a large edge between strong players), each move picking one of two search settings at random:
// - as black: depth 3 (p 0.8) or depth 4 → wins ~48% against grandmaster's white (152 games);
// - as white: depth 4 (p 0.65) or grandmaster's full search → white wins ~30% in master self-play (152 games each at 0.3 / 0.4).
function masterSearchOptions(aiColor) {
  if (aiColor === 'w') return Math.random() < 0.35 ? {} : { maxDepth: 4 };
  return { maxDepth: Math.random() < 0.8 ? 3 : 4 };
}

// Grandmaster as black, first move of a classic game: one of ten openings at random, chosen with the exact solver
// (scripts/math-duel-solver.cjs). b2+b3 and b4+b5 are the only winning first moves; the other eight lose, but leave
// white only 1-3 winning replies out of hundreds. Pairs are card values (6 and 9 read alike, so b1+b6 also covers b1+b9).
const GRAND_OPENING_BOOK = [[2, 3], [4, 5], [1, 6], [2, 8], [2, 7], [1, 8], [1, 7], [3, 6], [1, 5], [2, 4]];
function pickGrandOpening(aiHand, centerCards, aiColor) {
  if (aiColor !== 'b' || aiHand.length !== 9 || !aiHand.every(c => c.color === 'b')) return null;
  if (centerCards.length !== 1 || centerCards[0].id !== 'w9') return null;
  const [a, b] = GRAND_OPENING_BOOK[Math.floor(Math.random() * GRAND_OPENING_BOOK.length)];
  const want = [`b${a}`, `b${b}`];
  const move = generateValidMoves(aiHand, centerCards, Infinity)
    .find(m => m.hand.length === 2 && want.every(id => m.hand.some(c => c.id === id)));
  return move ? { ...move, forecast: { result: 'opening' } } : null;
}

// A mate score means the search proved the outcome against every reply (noise only touches non-mate evals).
function strongForecast(score) {
  const MATE = MathDuelStrong.MATE;
  if (score > MATE - 1000) {
    // Plies until the win, counted from the AI's current move; AI moves still needed after this one.
    const aiMovesLeft = Math.max(0, Math.ceil((MATE - score - 1) / 2));
    return { result: 'win', aiMovesLeft };
  }
  if (score < -MATE + 1000) return { result: 'loss' };
  return null;
}

function getCombinations(arr, size) {
  if (size === 0) return [[]];
  if (arr.length === 0) return [];
  const first = arr[0];
  const rest = arr.slice(1);
  return getCombinations(rest, size - 1).map(c => [first, ...c]).concat(getCombinations(rest, size));
}

function normalizeState(state) {
  return {
    whiteHand: [...state.whiteHand],
    blackHand: [...state.blackHand],
    centerCards: [...state.centerCards]
  };
}

function applyMove(state, move, isWhiteTurn) {
  const newState = {
    whiteHand: [...state.whiteHand],
    blackHand: [...state.blackHand],
    centerCards: move.discard.length > 0
      ? move.discard
      : state.centerCards.filter(c => !move.center.includes(c)).concat(move.hand)
  };

  if (isWhiteTurn) {
    newState.whiteHand = newState.whiteHand.filter(c => !move.hand.includes(c)).concat(move.center);
  } else {
    newState.blackHand = newState.blackHand.filter(c => !move.hand.includes(c)).concat(move.center);
  }
  return newState;
}

function gameResult(state, aiColor) {
  const oppColor = aiColor === 'w' ? 'b' : 'w';
  const aiOwn = state.whiteHand.filter(c => c.color === aiColor).length;
  const oppOwn = state.blackHand.filter(c => c.color === oppColor).length;

  if (state.whiteHand.length > 0 && aiOwn === 0) return 1;
  if (state.blackHand.length > 0 && oppOwn === 0) return -1;
  if (state.whiteHand.length < 2) return -1;
  if (state.blackHand.length < 2) return 1;
  return 0;
}

function evaluateState(state, aiColor) {
  const result = gameResult(state, aiColor);
  if (result === 1) return 10000000;
  if (result === -1) return -10000000;

  const oppColor = aiColor === 'w' ? 'b' : 'w';
  const aiOwn = state.whiteHand.filter(c => c.color === aiColor).length;
  const oppOwn = state.blackHand.filter(c => c.color === oppColor).length;

  let score = 0;
  score += (oppOwn - aiOwn) * 1200;
  // Cheap center pressure heuristic: higher center sum tends to reduce easy equations.
  const centerPressure = state.centerCards.reduce((sum, c) => sum + c.val, 0);
  score += centerPressure * 25;
  score += (state.blackHand.length - state.whiteHand.length) * 40;
  return score;
}

function generateValidMoves(activeHand, centerCards, keepCap = Infinity) {
  const ops = ['+', '-', '*', '/'];
  const moves = [];
  let handCombos = [];
  for (let i = 2; i <= 4; i++) handCombos = handCombos.concat(getCombinations(activeHand, i));
  let centerCombos = [];
  for (let i = 1; i <= 2; i++) centerCombos = centerCombos.concat(getCombinations(centerCards, i));

  for (const hCombo of handCombos) {
    for (const cCombo of centerCombos) {
      for (const op of ops) {
        const result = checkEquation(hCombo, op, cCombo);
        if (!result.success) continue;

        const tempCenter = centerCards.filter(c => !cCombo.includes(c)).concat(hCombo);
        if (tempCenter.length > 2) {
          let keepCombos = getCombinations(tempCenter, 2);
          keepCombos = keepCombos
            .map(keep => ({ keep, score: scoreKeepCombo(keep) }))
            .sort((a, b) => b.score - a.score)
            .slice(0, keepCap)
            .map(x => x.keep);

          for (const keep of keepCombos) {
            moves.push({ hand: hCombo, center: cCombo, op, discard: keep, eq: result.eq, cardsA: result.cardsA, cardsB: result.cardsB, witness: result });
          }
        } else {
          moves.push({ hand: hCombo, center: cCombo, op, discard: [], eq: result.eq, cardsA: result.cardsA, cardsB: result.cardsB, witness: result });
        }
      }
    }
  }
  return moves;
}

function scoreKeepCombo(keep) {
  return keep[0].val + keep[1].val;
}

function hashState(state, isAiTurn) {
  const pack = cards => cards.map(c => `${c.id}:${c.color}:${c.val}`).sort().join('|');
  return `${isAiTurn ? 'A' : 'O'}#${pack(state.whiteHand)}#${pack(state.blackHand)}#${pack(state.centerCards)}`;
}

function moveOrderingScore(state, move, aiColor, isAiTurn) {
  const child = applyMove(state, move, isAiTurn);
  const immediate = gameResult(child, aiColor);
  if (immediate === 1) return 10_000_000;

  let score = 0;
  const childEval = evaluateState(child, aiColor);
  score += childEval * 0.02;
  score += (move.center.length * 60);
  // 解放攻擊力：基本模式下出大牌有利於消耗手牌，不再對其進行任何懲罰
  return score;
}

function pickEasyMove(initialState, aiColor, moves) {
  let best = null;
  let bestScore = -Infinity;
  for (const move of moves) {
    const child = applyMove(initialState, move, true);
    const score = evaluateState(child, aiColor) + Math.random() * 30;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best || moves[Math.floor(Math.random() * moves.length)];
}

function alphaBetaRoot(initialState, aiColor, baseMoves, deadlineMs) {
  const transTable = new Map();
  let bestMove = null;
  let completedDepth = 0;

  const orderedRootMoves = [...baseMoves].sort((a, b) =>
    moveOrderingScore(initialState, b, aiColor, true) - moveOrderingScore(initialState, a, aiColor, true)
  );

  for (let depth = 1; depth <= 6; depth++) {
    if (performance.now() >= deadlineMs) break;

    let localBest = null;
    let localBestScore = -Infinity;
    let alpha = -Infinity;
    let beta = Infinity;
    let finishedDepth = true;

    for (const move of orderedRootMoves) {
      if (performance.now() >= deadlineMs) {
        finishedDepth = false;
        break;
      }

      const child = applyMove(initialState, move, true);
      const score = alphaBeta(child, depth - 1, alpha, beta, false, aiColor, deadlineMs, transTable);
      if (score > localBestScore) {
        localBestScore = score;
        localBest = move;
      }
      if (score > alpha) alpha = score;
    }

    if (finishedDepth && localBest) {
      bestMove = localBest;
      completedDepth = depth;
      orderedRootMoves.sort((a, b) => {
        const sa = a === localBest ? 1 : 0;
        const sb = b === localBest ? 1 : 0;
        return sb - sa;
      });
    } else {
      break;
    }
  }

  return { bestMove: bestMove || orderedRootMoves[0] || null, completedDepth };
}

function alphaBeta(state, depth, alpha, beta, isAiTurn, aiColor, deadlineMs, transTable) {
  if (performance.now() >= deadlineMs) return evaluateState(state, aiColor);

  const result = gameResult(state, aiColor);
  if (result === 1) return 9_000_000 + depth;
  if (result === -1) return -9_000_000 - depth;
  if (depth === 0) return evaluateState(state, aiColor);

  const key = `${depth}:${hashState(state, isAiTurn)}`;
  if (transTable.has(key)) return transTable.get(key);

  const activeHand = isAiTurn ? state.whiteHand : state.blackHand;
  const moves = generateValidMoves(activeHand, state.centerCards, 2);

  if (moves.length === 0) {
    const noMoveScore = isAiTurn ? -8_000_000 : 8_000_000;
    transTable.set(key, noMoveScore);
    return noMoveScore;
  }

  moves.sort((a, b) => moveOrderingScore(state, b, aiColor, isAiTurn) - moveOrderingScore(state, a, aiColor, isAiTurn));

  let best;
  if (isAiTurn) {
    best = -Infinity;
    for (const move of moves) {
      const child = applyMove(state, move, true);
      const score = alphaBeta(child, depth - 1, alpha, beta, false, aiColor, deadlineMs, transTable);
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (beta <= alpha) break;
      if (performance.now() >= deadlineMs) break;
    }
  } else {
    best = Infinity;
    for (const move of moves) {
      const child = applyMove(state, move, false);
      const score = alphaBeta(child, depth - 1, alpha, beta, true, aiColor, deadlineMs, transTable);
      if (score < best) best = score;
      if (score < beta) beta = score;
      if (beta <= alpha) break;
      if (performance.now() >= deadlineMs) break;
    }
  }

  transTable.set(key, best);
  return best;
}

self.onmessage = function(e) {
  const { difficulty, aiHand, opponentHand, centerCards, ruleMode, scores, winScore, aiColor: sentAiColor } = e.data;
  if (!aiHand || aiHand.length === 0) return self.postMessage(null);

  const aiColor = sentAiColor || (aiHand[0] ? aiHand[0].color : 'b');
  const whiteHand = aiHand;
  const blackHand = opponentHand;
  const isGrand = difficulty === 'grand'; // full-strength strong engine; 'hard' (master) uses a weakened setting of it
  const isHard = difficulty === 'hard' || isGrand;
  const initialState = normalizeState({ whiteHand, blackHand, centerCards });

  const moves = generateValidMoves(initialState.whiteHand, initialState.centerCards, isHard ? 10 : 4);
  if (moves.length === 0) return self.postMessage(null);

  let bestMove;

  if (ruleMode === 'RACE2') {
    bestMove = Race2AiStrategy.pickMove({
      initialState,
      moves,
      applyMove,
      generateValidMoves,
      aiColor,
      scores: scores || { WHITE: 0, BLACK: 0 },
      winScore: winScore || 2,
      deadlineMs: performance.now() + 4000
    });
  } else if (isHard) {
    const start = performance.now();
    const hardBudgetMs = 4300;
    const deadline = start + hardBudgetMs;

    for (const move of moves) {
      const child = applyMove(initialState, move, true);
      if (gameResult(child, aiColor) === 1) {
        bestMove = move;
        break;
      }
    }

    if (!bestMove && isGrand) bestMove = pickGrandOpening(initialState.whiteHand, initialState.centerCards, aiColor);
    if (!bestMove) bestMove = pickStrongMove(initialState.whiteHand, initialState.blackHand, initialState.centerCards, aiColor, hardBudgetMs,
      isGrand ? {} : masterSearchOptions(aiColor));

    if (!bestMove) {
      const searchResult = alphaBetaRoot(initialState, aiColor, moves, deadline);
      bestMove = searchResult.bestMove;
    }
  } else {
    bestMove = pickEasyMove(initialState, aiColor, moves);
  }

  if (!bestMove) return self.postMessage(null);

  self.postMessage({
    hand: bestMove.hand.map(c => c.id),
    center: bestMove.center.map(c => c.id),
    op: bestMove.op,
    discard: bestMove.discard.length > 0 ? bestMove.discard.map(c => c.id) : [],
    eq: bestMove.eq,
    cardsA: bestMove.cardsA,
    cardsB: bestMove.cardsB,
    witness: bestMove.witness,
    forecast: bestMove.forecast || null
  });
};
