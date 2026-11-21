import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const context = vm.createContext({});
context.self = context;
for (const path of ['../shared/flow-guide.js', '../shared/equation-witness.js', '../math-duel/tutorial.js']) {
  vm.runInContext(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), context);
}
const tutorial = context.MathDuelTutorial;
const solve = context.MathDuelEquation.checkEquation;
const guide = context.FlowGuide;
const cards = ids => ids.split(' ').map(id => ({ id, val: Number(id.slice(1)), color: id[0] }));

function opening() {
  return {
    turn: 'BLACK',
    state: 'PLAYING',
    blackHand: cards('b1 b2 b3 b4 b5 b6 b7 b8 b9'),
    whiteHand: cards('w1 w2 w3 w4 w5 w6 w7 w8'),
    center: cards('w9'),
    selections: { hand: [], center: [], operator: null }
  };
}

function play(game, handIds, centerIds, operator) {
  game.selections = { hand: handIds.split(' '), center: centerIds.split(' '), operator };
  const { hand, center } = game.selections;
  const handKey = game.turn === 'BLACK' ? 'blackHand' : 'whiteHand';
  const played = game[handKey].filter(card => hand.includes(card.id));
  const taken = game.center.filter(card => center.includes(card.id));
  const equation = solve(played, operator, taken);
  assert.ok(equation.success);
  game[handKey] = game[handKey].filter(card => !hand.includes(card.id)).concat(taken);
  game.center = game.center.filter(card => !center.includes(card.id)).concat(played);
  game.turn = game.turn === 'BLACK' ? 'WHITE' : 'BLACK';
  return equation;
}

function afterDivision() {
  const game = opening();
  assert.ok(tutorial.isExpectedBoard(0, game));
  assert.equal(play(game, 'b8 b1', 'w9', '+').eq, '1 + 8 = 9');
  const ai = tutorial.createAiMove(1, game, solve);
  assert.equal(ai.eq, '12 + 6 = 18');
  play(game, ai.hand.join(' '), ai.center.join(' '), ai.op);
  game.center = game.center.filter(card => ai.discard.includes(card.id));
  assert.ok(tutorial.isExpectedBoard(2, game));
  assert.equal(play(game, 'b7 b6 b3 b2', 'w2', '/').eq, '72 ÷ 36 = 2');
  assert.deepEqual(game.center.map(card => card.id).sort(), ['b2', 'b3', 'b6', 'b7', 'w1']);
  return game;
}

test('division preserves the unclaimed white 1 and all ten retention pairs branch correctly', () => {
  const game = afterDivision();
  const center = game.center;
  let counts = { flip: 0, ordinary: 0 };
  for (let i = 0; i < center.length - 1; i += 1) {
    for (const second of center.slice(i + 1)) {
      game.center = [center[i], second];
      assert.ok(tutorial.isExpectedBoard(3, game));
      const move = tutorial.createAiMove(3, game, solve);
      if (game.center.some(card => card.id === 'b6')) {
        counts.flip += 1;
        assert.equal(move.eq, '4 + 5 = 9');
        assert.equal(move.witness.target.hasAlternateDigit, true);
        assert.deepEqual(Array.from(move.discard), ['w4', 'w5']);
      } else {
        counts.ordinary += 1;
        assert.equal(move, null);
      }
    }
  }
  assert.deepEqual(counts, { flip: 4, ordinary: 6 });
  assert.deepEqual(game.blackHand.map(card => card.id).sort(), ['b4', 'b5', 'b9', 'w2', 'w9']);
});

test('completes only after the fourth real turn and release of the handoff', () => {
  const game = opening();
  let state = guide.createGuideState(tutorial.definition);
  const dispatch = event => { state = guide.advanceGuide(state, tutorial.definition, event, { game }).state; };
  dispatch({ type: 'checkpoint', key: 'opening' });
  dispatch({ type: 'continue' });
  for (const [index, actor] of ['BLACK', 'WHITE', 'BLACK', 'WHITE'].entries()) {
    dispatch({ type: 'turn.completed', actor, action: index + 1 });
    assert.equal(state.status, 'active');
  }
  dispatch({ type: 'checkpoint', key: 'handoff-flip' });
  dispatch({ type: 'handoff' });
  assert.equal(state.status, 'active');
  dispatch({ type: 'continue' });
  dispatch({ type: 'handoff' });
  assert.equal(state.status, 'completed');
});

test('scripted dialogue is available in both languages and the review has two victory conditions', () => {
  const { intro, heading, conditions } = tutorial.lessonReview;
  const keys = [...intro, heading, ...conditions, ...tutorial.definition.steps.flatMap(({ checkpoints }) =>
    Object.values(checkpoints).flatMap(frames => frames.flatMap(frame => frame.lines))
  )];
  for (const key of keys) {
    assert.ok(tutorial.text(key, 'zh'), key);
    assert.ok(tutorial.text(key, 'en'), key);
  }
  assert.equal(conditions.length, 2);
  assert.equal(tutorial.text('opponentHistory', 'zh'), '白6被移出遊戲；畫面上方是對手剛才的算式。');
});

test('preference flags remain independent of replay', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  assert.equal(tutorial.shouldOffer(tutorial.readPreferences(storage)), true);
  tutorial.writePreferences(storage, { dontShow: true, completed: false });
  assert.equal(tutorial.shouldOffer(tutorial.readPreferences(storage)), false);
  assert.equal(tutorial.readPreferences(storage).completed, false);
  tutorial.writePreferences(storage, { dontShow: false, completed: true });
  assert.equal(tutorial.shouldOffer(tutorial.readPreferences(storage)), false);
  assert.equal(tutorial.readPreferences(storage).dontShow, false);
});
