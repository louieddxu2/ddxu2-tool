(function attachTutorial(global) {
  'use strict';

  const STORAGE_KEY = 'mathDuelGuide_v2';
  const actions = [
    { side: 'BLACK', hand: ['b1', 'b8'], op: '+', center: ['w9'] },
    { side: 'WHITE', hand: ['w1', 'w2', 'w6'], op: '+', center: ['b1', 'b8'], keep: ['w1', 'w2'] },
    { side: 'BLACK', hand: ['b2', 'b3', 'b6', 'b7'], op: '/', center: ['w2'] },
    { side: 'WHITE', hand: ['w4', 'w5'], op: '+', center: ['b6'], keep: ['w4', 'w5'] }
  ];

  const RULE_LINES = new Set([
    'setup', 'firstTrade', 'twoDigits', 'noMoves', 'allOpposite', 'twoOperands', 'cardCount',
    'keepLimit', 'flipRule', 'flipWhiteNine', 'stopOpponent', 'swapColors'
  ]);
  const COPY = {
    zh: {
      welcome: '歡迎來到Math Duel～\n這是一款兩人對戰的數字運算卡牌遊戲。',
      setup: '黑色與白色玩家分別有數字1～9的卡牌，白9一開始就在場中央。',
      start: '遊戲的勝負待會再提，先試著操作一下吧。',
      firstHand: '點擊你手牌中的1和8，它們相加可得場中央的9。',
      firstOperator: '點擊加法。',
      firstTarget: '點擊場中央的9。',
      firstEquation: '系統會自動將數字組成合法的運算，即畫面中的1＋8＝9。',
      send: '按下送出。',
      firstTrade: '你計算出的結果會拿到你手上，而打出的牌會進到場中央。',
      opponentTurn: '接著輪到對手了，此時場中央是1、8。',
      opponentEquation: '對手使用1、2組成12，再加上一張6，計算出場中央的18。',
      twoDigits: '遊戲中的數字卡都可以組成二位數！',
      opponentTrade: '對手收下黑1、黑8到手上，而白1、2、6進到場中央。',
      opponentKeep: ['場中央只能容納2張牌，', '對手選擇保留白1、白2。'],
      opponentHistory: '白6被移出遊戲；畫面上方是對手剛才的算式。',
      yourTurn: '接著就又輪到你了。',
      waysToWin: '遊戲就這樣輪流進行，獲勝的方式有兩種：',
      noMoves: '你的對手無法組成合法的運算。',
      allOpposite: '在你回合結束時，你的手牌都是對方的顏色。',
      handCount: '現在你仍有7張黑牌，只有1張白牌。',
      division: '要消耗黑牌，可以用72÷36＝2',
      divisionSelect: '請分別點擊手牌、運算符號、場中央的牌。',
      divisionReady: '組成算式了～',
      twoOperands: '每次計算都是由兩數運算，得出場中央的結果。',
      cardCount: '所以每次都是出2～4張手牌，取回場中央1～2張牌。',
      divisionTrade: '你拿到了白2，消耗了黑2、3、6、7。',
      keepLimit: '場中央只能留2張牌。',
      keepChoice: '點選你要留的兩張後，按下確認。',
      keptSix: '你留下了6！',
      flipRule: '在這遊戲中，6可以轉過來當9使用！反之亦然。',
      flippedEquation: '對手用4＋5＝9（你的黑6轉過來的）',
      handoffA: '教學就到這裡～輪到你了，想辦法獲勝吧！',
      handoffB: '對手出完牌，又輪到你了。',
      lastRule: '最後一個小規則：',
      flipWhiteNine: '數字6可以轉過來當作9使用，反之亦然。',
      tryIt: '有需要的話就用用看吧，教學就到這邊～',
      continueGame: '你可以繼續完成此局，或點選右邊按鈕，',
      continueMode: '切換成同機雙人對戰，或挑戰更強大的AI對手。',
      winConditions: '勝利條件：',
      stopOpponent: '讓對手無法運算。',
      swapColors: '運算完後手牌中都是對手的顏色。',
      undo: '再點出牌區中亮起的牌，取消選取。',
      fixOperator: '請選亮起的運算符號。',
      fixSelection: '請選亮起的牌，完成這一步的算式。',
      handFull: ['手牌最多選四張，', '再點已選的手牌可取消。'],
      targetFull: ['目標最多選兩張，', '再點已選的目標可取消。'],
      keepFull: '可以再點已選的場牌取消保留。'
    },
    en: {
      welcome: 'Welcome to Math Duel! It’s a two-player card game about arithmetic.',
      setup: 'Black and White each have cards numbered 1 to 9. White’s 9 starts in the center.',
      start: 'We’ll talk about winning in a moment. Let’s try a move first.',
      firstHand: 'Tap the 1 and 8 in your hand. They add up to the 9 in the center.',
      firstOperator: 'Tap addition.',
      firstTarget: 'Tap the 9 in the center.',
      firstEquation: 'The game arranges the numbers into a valid equation, as shown: 1 + 8 = 9.',
      send: 'Press Send Equation.',
      firstTrade: 'The target card goes into your hand, and the cards you played go to the center.',
      opponentTurn: 'It’s your opponent’s turn. There’s a 1 and an 8 in the center.',
      opponentEquation: 'Your opponent makes 12 with a 1 and a 2, then adds a 6 to match the 18 in the center.',
      twoDigits: 'You can combine two number cards to make a two-digit number!',
      opponentTrade: 'Your opponent takes black 1 and 8 and puts white 1, 2 and 6 in the center.',
      opponentKeep: ['Only two cards can stay in the center.', ' Your opponent keeps white 1 and 2.'],
      opponentHistory: 'White 6 leaves the game. Your opponent’s last equation is at the top of the screen.',
      yourTurn: 'Now it’s your turn again.',
      waysToWin: 'You keep taking turns like this. There are two ways to win:',
      noMoves: 'Your opponent can’t make a valid equation.',
      allOpposite: 'At the end of your turn, every card in your hand is your opponent’s color.',
      handCount: 'You still have seven black cards and just one white card.',
      division: 'Play 72 ÷ 36 = 2 to get black cards out of your hand.',
      divisionSelect: 'Tap the cards in your hand, the operator, and the card in the center.',
      divisionReady: 'You made an equation!',
      twoOperands: 'Each equation combines two numbers to match a target in the center.',
      cardCount: 'Each turn, you play two to four hand cards and take one or two cards from the center.',
      divisionTrade: 'You took white 2 and played black 2, 3, 6 and 7.',
      keepLimit: 'Only two cards can stay in the center.',
      keepChoice: 'Tap the two you want to keep, then press Confirm Keep.',
      keptSix: 'You kept the 6!',
      flipRule: 'In this game, a 6 can turn into a 9, and a 9 can turn into a 6.',
      flippedEquation: 'Your opponent uses 4 + 5 = 9, with your black 6 turned into a 9.',
      handoffA: 'That’s the tutorial! It’s your turn. Go for the win!',
      handoffB: 'Your opponent has played. It’s your turn again.',
      lastRule: 'One last rule:',
      flipWhiteNine: 'A 6 can turn into a 9, and a 9 can turn into a 6.',
      tryIt: 'Try it when it helps. That’s the end of the tutorial!',
      continueGame: 'Finish this game, or use the button on the right',
      continueMode: 'to switch to local two-player play or challenge a stronger AI.',
      winConditions: 'Ways to win:',
      stopOpponent: 'Leave your opponent without a valid equation.',
      swapColors: 'End your turn with a hand entirely in your opponent’s color.',
      undo: 'Tap the highlighted card in the equation area to deselect it.',
      fixOperator: 'Choose the highlighted operator.',
      fixSelection: 'Choose the highlighted cards to complete this equation.',
      handFull: ['Choose up to four hand cards.', ' Tap a selected card to deselect it.'],
      targetFull: ['Choose up to two targets.', ' Tap a selected target to deselect it.'],
      keepFull: 'Tap a selected center card again to change which two you keep.'
    }
  };

  const focus = (area, side = 'BLACK', cardIds = [], operator) => ({ area, side, cardIds, operator });
  const cards = (area, cardIds, side) => focus(area, side, cardIds);
  const frame = (lines, targets = [], mode = 'tap', anchor = targets[0]) => ({ lines, targets, mode, anchor });
  const observe = (lines, targets = [], anchor) => frame(lines, targets, 'observe', anchor);
  const observeArea = (lines, targets, anchor) => ({ ...observe(lines, targets, anchor), broad: true });
  const blackEquation = focus('equation');
  const whiteEquation = focus('equation', 'WHITE');
  const field = focus('center-area');
  const hand = focus('hand-area');
  const send = focus('send');
  const firstTrade = observeArea(['firstTrade', 'opponentTurn'], [field, hand]);
  const opponentEquation = observeArea(['opponentEquation', 'twoDigits'], [whiteEquation]);
  const opponentTrade = observeArea(['opponentTrade', 'opponentKeep'], [field, focus('hand-area', 'WHITE')]);
  const keptSix = observe(['keptSix', 'flipRule'], [cards('center', ['b6'])]);
  const flippedEquation = observe(['flippedEquation'], [cards('equation-target', ['b6'], 'WHITE')]);
  const lessonReview = { intro: ['continueGame', 'continueMode'], heading: 'winConditions', conditions: ['stopOpponent', 'swapColors'] };
  const sameIds = (a, b) => a.length === b.length && b.every(id => a.includes(id));
  const isFlipBranch = game => game.center.some(card => card.id === 'b6');

  const boards = [
    { BLACK: Array.from({ length: 9 }, (_, i) => `b${i + 1}`), WHITE: Array.from({ length: 8 }, (_, i) => `w${i + 1}`), center: ['w9'] }
  ];
  for (const action of actions.slice(0, 3)) {
    const previous = boards.at(-1);
    boards.push({
      ...previous,
      [action.side]: previous[action.side].filter(id => !action.hand.includes(id)).concat(action.center),
      center: previous.center.filter(id => !action.center.includes(id)).concat(action.hand)
    });
    if (action.keep) boards.at(-1).center = action.keep;
  }

  function isExpectedBoard(index, game) {
    const board = boards[index];
    if (!board) return index === 4 && game.turn === 'BLACK';
    const center = game.center.map(card => card.id);
    return game.turn === actions[index].side &&
      sameIds(game.blackHand.map(card => card.id), board.BLACK) &&
      sameIds(game.whiteHand.map(card => card.id), board.WHITE) &&
      (index === 3
        ? center.length === 2 && new Set(center).size === 2 && center.every(id => board.center.includes(id))
        : sameIds(center, board.center));
  }

  function matchesTask(index, game) {
    if (index === 3 && !isFlipBranch(game)) return true;
    const action = actions[index];
    return Boolean(action && action.side === game.turn && action.op === game.selections.operator &&
      sameIds(game.selections.hand, action.hand) && sameIds(game.selections.center, action.center));
  }

  function createAiMove(index, game, solve) {
    const action = actions[index];
    if (action?.side !== 'WHITE' || !isExpectedBoard(index, game) || (index === 3 && !isFlipBranch(game))) return null;
    const hand = game.whiteHand.filter(card => action.hand.includes(card.id));
    const center = game.center.filter(card => action.center.includes(card.id));
    const witness = solve(hand, action.op, center);
    if (!witness.success) return null;
    return { hand: action.hand, center: action.center, op: action.op, discard: action.keep, witness, eq: witness.eq };
  }

  function playGuidance(index, { game, notice, rejected }) {
    if (game.state === 'DISCARDING') {
      const ready = game.discardSelections.length === 2;
      const lines = ['keepLimit', 'keepChoice', ...(notice === 'keep' ? ['keepFull'] : [])];
      return { ...frame(lines, ready ? [send] : [field], 'tap', field), broad: !ready };
    }
    const first = index === 0;
    const action = actions[index];
    const selection = game.selections;
    const wrongHand = selection.hand.filter(id => !action.hand.includes(id));
    const wrongTarget = selection.center.filter(id => !action.center.includes(id));
    const missingHand = action.hand.filter(id => !selection.hand.includes(id));
    const missingTarget = action.center.filter(id => !selection.center.includes(id));
    const operator = focus('operator', 'BLACK', [], action.op);
    const division = ['handCount', 'division', 'divisionSelect'];
    if (game.state === 'ANIMATING') {
      return first ? observe(['firstTrade']) : observe(['divisionReady', 'twoOperands', 'cardCount'], [blackEquation]);
    }
    if (wrongHand.length || wrongTarget.length) {
      const targets = [];
      if (wrongHand.length) targets.push(cards('equation-hand', wrongHand));
      if (wrongTarget.length) targets.push(cards('equation-target', wrongTarget));
      return frame(['undo'], targets);
    }
    if (notice === 'hand') return frame(['handFull'], [cards('equation-hand', selection.hand)]);
    if (notice === 'target') return frame(['targetFull'], [cards('equation-target', selection.center)]);
    if (matchesTask(index, game)) {
      const lines = first ? ['firstEquation', 'send'] : ['divisionReady', 'twoOperands', 'cardCount', 'send'];
      return frame(lines, [send], 'tap', blackEquation);
    }
    if (missingHand.length) return frame(first ? ['start', 'firstHand'] : division, [cards('hand', missingHand)]);
    if (selection.operator !== action.op) {
      return frame(first ? ['firstOperator'] : rejected ? ['fixOperator'] : division, [operator]);
    }
    return frame(first ? ['firstTarget'] : rejected ? ['fixSelection'] : division, [cards('center', missingTarget)]);
  }

  const moveStep = (index, view, checkpoints) => ({
    complete: event => event.type === 'turn.completed' && event.actor === actions[index].side && event.action === index + 1,
    view, checkpoints
  });

  function firstOpponentGuidance({ game }) {
    if (game.state === 'DISCARDING') return opponentTrade;
    return game.aiMoveInfo || game.movePreview ? opponentEquation : firstTrade;
  }

  function secondOpponentGuidance({ game }) {
    if (game.selections.center.includes('b6') || game.lastMove?.centerCards.some(card => card.id === 'b6')) return flippedEquation;
    if (isFlipBranch(game)) return keptSix;
    return game.aiMoveInfo ? observe([], [whiteEquation]) : observe([]);
  }

  const definition = {
    id: 'math-duel-live-handoff',
    steps: [
      moveStep(0, snapshot => playGuidance(0, snapshot), {
        opening: [observeArea(['welcome', 'setup'], [hand, focus('hand-area', 'WHITE'), field], field)]
      }),
      moveStep(1, firstOpponentGuidance, {
        'before-plan': [firstTrade],
        'before-exchange': [opponentEquation],
        'before-keep': [opponentTrade]
      }),
      moveStep(2, snapshot => playGuidance(2, snapshot), {
        'before-play': [
          observeArea(['opponentHistory', 'yourTurn'], [whiteEquation]),
          observe(['waysToWin', 'noMoves'], [], field),
          observeArea(['waysToWin', 'noMoves', 'allOpposite'], [hand], field)
        ],
        'before-keep': [observeArea(['divisionTrade'], [hand, field], field)]
      }),
      moveStep(3, secondOpponentGuidance, {
        'before-plan-flip': [keptSix],
        'before-exchange-flip': [flippedEquation]
      }),
      {
        complete: event => event.type === 'handoff',
        view: () => observe([]),
        checkpoints: {
          'handoff-flip': [observeArea(['handoffA'], [hand, field], field)],
          handoff: [observe(['handoffB', 'lastRule', 'flipWhiteNine', 'tryIt'], [cards('hand', ['w9'])])]
        }
      }
    ]
  };

  function placePrompt(size, viewport, anchor, obstacles, otherCards, preferred) {
    const edge = 8;
    const gaps = [10, 2, 0];
    const { width, height } = size;
    const centerX = (anchor.left + anchor.right) / 2;
    const centerY = (anchor.top + anchor.bottom) / 2;
    const clamp = (value, limit) => Math.max(edge, Math.min(value, limit - edge));
    const protectedAreas = [anchor, ...obstacles];
    const nearby = [...protectedAreas, ...otherCards];
    const columns = new Set([edge, viewport.width - width - edge, centerX - width / 2,
      ...nearby.flatMap(rect => gaps.flatMap(gap => [rect.left - width - gap, rect.right + gap]))]
      .map(x => clamp(x, viewport.width - width)));
    const rows = new Set([edge, viewport.height - height - edge, centerY - height / 2,
      ...nearby.flatMap(rect => gaps.flatMap(gap => [rect.top - height - gap, rect.bottom + gap]))]
      .map(y => clamp(y, viewport.height - height)));
    const bounds = (left, top) => ({ left, top, right: left + width, bottom: top + height });
    const overlappingArea = ({ left, top, right, bottom }, rect) =>
      Math.max(0, Math.min(right, rect.right) - Math.max(left, rect.left)) *
      Math.max(0, Math.min(bottom, rect.bottom) - Math.max(top, rect.top));
    let best = preferred && bounds(preferred.left, preferred.top);
    if (best && (best.left < edge || best.top < edge || best.right > viewport.width - edge ||
      best.bottom > viewport.height - edge || nearby.some(rect => overlappingArea(best, rect) > 0))) best = null;
    let bestScore = Infinity;
    if (!best) {
      for (const left of columns) {
        for (const top of rows) {
          const candidate = bounds(left, top);
          const { right, bottom } = candidate;
          const distanceX = Math.max(0, left - anchor.right, anchor.left - right);
          const distanceY = Math.max(0, top - anchor.bottom, anchor.top - bottom);
          const alignX = Math.abs(left + width / 2 - centerX);
          const alignY = Math.abs(top + height / 2 - centerY);
          const distance = Math.hypot(distanceX, distanceY);
          const score = protectedAreas.reduce((sum, rect) => sum + overlappingArea(candidate, rect), 0) * 100 +
            otherCards.reduce((sum, rect) => sum + overlappingArea(candidate, rect), 0) * 2 +
            distance + (alignX + alignY) * .18 + (distance < 6 ? 14 : 0);
          if (score < bestScore) {
            best = candidate;
            bestScore = score;
          }
        }
      }
    }
    const { left, top, right, bottom } = best;
    const margin = 14;
    if (centerX >= left + margin && centerX <= right - margin) {
      if (anchor.top - bottom >= 5) return { left, top, side: 'bottom', offset: centerX - left };
      if (top - anchor.bottom >= 5) return { left, top, side: 'top', offset: centerX - left };
    }
    if (centerY >= top + margin && centerY <= bottom - margin) {
      if (anchor.left - right >= 5) return { left, top, side: 'right', offset: centerY - top };
      if (left - anchor.right >= 5) return { left, top, side: 'left', offset: centerY - top };
    }
    return { left, top };
  }

  function readPreferences(storage) {
    try {
      const saved = JSON.parse(storage?.getItem(STORAGE_KEY) || 'null');
      return { dontShow: saved?.dontShow === true, completed: saved?.completed === true };
    } catch { return { dontShow: false, completed: false }; }
  }

  function writePreferences(storage, preferences) {
    try { storage?.setItem(STORAGE_KEY, JSON.stringify({ dontShow: preferences.dontShow === true, completed: preferences.completed === true })); } catch { /* The lesson also works without persistent storage. */ }
  }

  function lineCopy(key, language) {
    const copy = (COPY[language] || COPY.zh)[key];
    if (Array.isArray(copy)) return { text: copy.join(''), ruleLength: copy[0].length };
    return { text: copy, ruleLength: RULE_LINES.has(key) ? copy.length : 0 };
  }

  global.MathDuelTutorial = Object.freeze({
    STORAGE_KEY, definition, lessonReview, isExpectedBoard, isFlipBranch, matchesTask, createAiMove, placePrompt,
    readPreferences, writePreferences, shouldOffer: preferences => !preferences.dontShow && !preferences.completed,
    lineCopy, text: (key, language) => lineCopy(key, language).text
  });
})(typeof window !== 'undefined' ? window : globalThis);
