import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mathDuelGuide_v2', JSON.stringify({ dontShow: true, completed: false })));
});

for (const [ruleMode, score, wins] of [['CLASSIC', 0, true], ['RACE2', 1, true], ['RACE2', 0, false]]) {
  test(`resolves the all-opposite hand in ${ruleMode} with ${score} points before the trade`, async ({ page }, testInfo) => {
    await page.addInitScript(({ ruleMode, score }) => {
      localStorage.setItem('mathDuelLang', 'zh');
      const key = 'mathDuelState_v1.6.3';
      if (localStorage.getItem(key)) return;
      const card = (color, val) => ({ id: color + val, color, val });
      localStorage.setItem(key, JSON.stringify({
        mode: 'PVP', ruleMode, turn: 'BLACK', state: 'PLAYING', winner: null,
        scores: { BLACK: score, WHITE: 0 }, winScore: 2,
        blackHand: [card('b', 1), card('b', 2), card('b', 3), card('w', 4)],
        whiteHand: [2, 3, 6, 7, 8, 9].map(val => card('w', val)).concat([4, 5, 6, 7, 8, 9].map(val => card('b', val))),
        center: [card('w', 1), card('w', 5)],
        selections: { hand: [], center: [], operator: null }, discardSelections: []
      }));
    }, { ruleMode, score });
    await page.goto('/math-duel/');
    for (const [zone, id] of [['black-hand', 'b1'], ['black-hand', 'b2'], ['black-hand', 'b3'], ['center-cards', 'w1'], ['center-cards', 'w5']]) {
      // Remaining cards slide into new slots after each pick; let that motion finish so the next tap lands on the card, not its old spot.
      await page.locator(`#${zone} [data-card-id="${id}"]`).click();
      await expect(page.locator(`#card-motion-layer [data-card-id="${id}"]`)).toHaveCount(1);
      await expect(page.locator('#card-motion-layer [data-card-id]')).toHaveCount(0);
      await expect(page.locator(`#black-equation [data-card-id="${id}"]`)).toBeVisible();
    }
    await page.locator('#black-actions [data-op="+"]').click();
    const action = page.locator('#black-actions [data-role="main-btn"]');
    await expect(page.locator('#card-motion-layer [data-card-id]')).toHaveCount(0);
    await page.evaluate(() => {
      const states = new Set();
      const track = () => states.add(document.body.dataset.gameState);
      new MutationObserver(track).observe(document.body, { attributes: true, attributeFilter: ['data-game-state'] });
      window.visitedMatchStates = states;
    });
    await action.click();
    const result = page.locator('#black-actions .match-result');
    const center = page.locator('#center-cards [data-card-id]');
    if (wins) {
      await expect(result).toContainText('黑方獲勝！');
      await expect(result).toContainText('手牌全是對手的顏色');
      await expect(page.locator('#game-board')).toHaveAttribute('data-winner', 'BLACK');
      await expect(page.locator('#black-hand [data-card-id="w4"]')).toHaveCSS('opacity', '1');
      await expect(action).toHaveText('再玩一局');
      expect(await page.evaluate(() => window.visitedMatchStates.has('DISCARDING'))).toBe(false);
      await expect(center).toHaveCount(2);
      await expect(page.locator('#black-equation [data-card-id="b3"]')).toBeVisible();
      if (ruleMode === 'RACE2') await expect(page.locator('#black-score')).toHaveText('黑 2');
      await page.reload();
      await expect(result).toBeVisible();
      await expect(center).toHaveCount(2);
      if (ruleMode === 'CLASSIC') {
        await page.screenshot({ path: testInfo.outputPath('color-match-victory.png'), scale: 'css', animations: 'disabled' });
        await page.evaluate(() => {
          const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
          saved.state = 'DISCARDING';
          saved.winner = null;
          saved.center = saved.lastMove.handCards;
          delete saved.endReason;
          localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
        });
        await page.reload();
        await expect(result).toBeVisible();
        await expect(center).toHaveCount(2);
      }
      await action.click();
      await expect(result).toBeHidden();
      await expect(page.locator('#game-board')).toHaveAttribute('data-winner', '');
    } else {
      await expect(action).toHaveText('確認保留 (0/2)');
      await expect(center).toHaveCount(3);
      await expect(result).toBeHidden();
      await center.nth(0).click();
      await center.nth(1).click();
      await action.click();
      await expect(page.locator('#black-score')).toHaveText('黑 1');
      await expect(page.locator('#white-turn-status')).toHaveClass(/is-current/);
    }
  });
}

for (const stuckSide of ['WHITE', 'BLACK']) {
  test(`shows the solo result with no valid equation on ${stuckSide}'s turn`, async ({ page }) => {
    await page.addInitScript(stuckSide => {
      localStorage.setItem('mathDuelLang', 'zh');
      localStorage.setItem('mathDuelState_v1.6.3', JSON.stringify({
        mode: 'AI_EASY', ruleMode: 'CLASSIC', turn: stuckSide, aiSide: 'WHITE', aiColor: 'w', playerColor: 'b',
        state: 'PLAYING', winner: null,
        blackHand: [{ id: 'b1', val: 1, color: 'b' }],
        whiteHand: [{ id: 'w1', val: 1, color: 'w' }],
        center: [{ id: 'w9', val: 9, color: 'w' }],
        selections: { hand: [], center: [], operator: null }, discardSelections: []
      }));
    }, stuckSide);
    await page.goto('/math-duel/');
    const humanWon = stuckSide === 'WHITE';
    await expect(page.locator('#black-actions .match-result-title')).toHaveText(humanWon ? '你贏了！' : 'AI 獲勝');
    await expect(page.locator('#black-actions .match-result-detail')).toHaveText(humanWon ? 'AI 已無法組成算式' : '你已無法組成算式');
    await expect(page.locator('#notice-modal')).toBeHidden();
    await expect(page.locator('#game-board')).toHaveAttribute('data-result-tone', humanWon ? 'win' : 'loss');
    await expect(page.locator('#black-actions [data-role="main-btn"]')).toBeEnabled();
  });
}

test('keeps the play hint after selections and moves it to the next human player', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  await page.goto('/math-duel/index.html');

  const blackHint = page.locator('#black-play-hint');
  const whiteHint = page.locator('#white-play-hint');
  await expect(blackHint).toBeVisible();
  await expect(blackHint).toContainText('系統自動排列算式，不必依順序點選');
  await expect(whiteHint).toBeHidden();
  await expect(page.locator('#black-equation #black-play-hint')).toBeVisible();
  await expect(page.locator('#white-equation #white-play-hint')).toHaveCount(1);
  await expect(page.locator('#white-area .play-hint, #black-area .play-hint')).toHaveCount(0);
  const tableBefore = await page.locator('#table-area').boundingBox();

  await page.locator('#center-cards [data-card-id="w9"]').click();
  await expect(blackHint).toBeVisible();
  await page.locator('#black-actions [data-op="+"]').click();
  await expect(blackHint).toBeVisible();
  await page.locator('#black-hand [data-card-id="b5"]').click();
  await expect(blackHint).toBeVisible();
  await page.locator('#black-hand [data-card-id="b1"]').click();
  await expect(page.locator('#black-actions [data-role="main-btn"]')).toBeEnabled();
  await expect(blackHint).toBeVisible();
  expect(await page.locator('#table-area').boundingBox()).toEqual(tableBefore);
  await expect(page.locator('#card-motion-layer [data-card-id]')).toHaveCount(0, { timeout: 2000 });
  await page.screenshot({ path: testInfo.outputPath('black-player-hint-after-selection.png') });

  await page.locator('.utility-language').click();
  await expect(blackHint).toContainText('tap in any order');
  await expect(blackHint).toBeVisible();
  await page.locator('#black-actions [data-role="main-btn"]').click();
  await expect(whiteHint).toBeVisible({ timeout: 7000 });
  await expect(blackHint).toBeHidden();
  await expect(page.locator('body')).not.toHaveClass(/is-turning/, { timeout: 2000 });
  expect(await page.locator('#table-area').boundingBox()).toEqual(tableBefore);

  const history = page.locator('#black-equation [data-role="stage-hand-cards"]');
  const historyBefore = await history.innerHTML();
  await page.locator('#white-hand [data-card-id="w2"]').click();
  await expect(whiteHint).toBeVisible();
  await expect(page.locator('#card-motion-layer [data-card-id]')).toHaveCount(0, { timeout: 2000 });
  const whiteGeometry = await page.evaluate(() => {
    const hint = document.querySelector('#white-play-hint').getBoundingClientRect();
    const playedCards = document.querySelector('#white-equation .play-stage-grid').getBoundingClientRect();
    const cards = [...document.querySelectorAll('#white-equation [data-card-id]')].map(card => card.getBoundingClientRect().toJSON());
    const cardsClearOfHint = cards.every(card => card.top >= hint.bottom);
    return { hintBelowCardsFromWhiteView: hint.bottom <= playedCards.top && cardsClearOfHint, hint: hint.toJSON(), playedCards: playedCards.toJSON(), cards };
  });
  await page.screenshot({ path: testInfo.outputPath('white-player-hint-after-selection.png') });
  expect(whiteGeometry.hintBelowCardsFromWhiteView, JSON.stringify(whiteGeometry)).toBe(true);
  expect(await history.innerHTML()).toBe(historyBefore);

  await page.locator('#white-actions [data-role="giveup-btn"]').click();
  await page.locator('#notice-ok').click();
  await expect(whiteHint).toBeHidden();
  await expect(blackHint).toBeHidden();
});

test('fits persistent hints below played cards in both orientations and languages', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  for (const viewport of [{ width: 320, height: 480 }, { width: 360, height: 640 }, { width: 390, height: 844 }, { width: 800, height: 360 }, { width: 900, height: 500 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/math-duel/index.html');
    for (const language of ['zh', 'en']) {
      if (language === 'en') {
        await page.locator('.utility-language').click();
        await page.locator('#black-hand [data-card-id="b1"]').click();
        await page.locator('#black-hand [data-card-id="b5"]').click();
        await page.locator('#center-cards [data-card-id="w9"]').click();
        await page.locator('#black-actions [data-op="+"]').click();
        await expect(page.locator('#black-actions [data-role="main-btn"]')).toBeEnabled();
        await expect(page.locator('#card-motion-layer [data-card-id]')).toHaveCount(0, { timeout: 2000 });
      }
      await expect(page.locator('#black-play-hint')).toBeVisible();
      const layout = await page.evaluate(() => {
        const hint = document.querySelector('#black-play-hint');
        const hintRect = hint.getBoundingClientRect();
        const area = document.querySelector('#black-equation').getBoundingClientRect();
        const playedCards = document.querySelector('#black-equation .play-stage-grid').getBoundingClientRect();
        const textRects = [...hint.querySelectorAll('span')].flatMap(span => {
          const range = document.createRange();
          range.selectNodeContents(span);
          return [...range.getClientRects()];
        });
        const controls = [...document.querySelectorAll('.utility-rail .table-icon')].map(control => control.getBoundingClientRect());
        const hintClearOfControls = textRects.every(text => controls.every(control => text.bottom <= control.top || text.top >= control.bottom || text.right <= control.left || text.left >= control.right));
        const playedCardsFit = [...document.querySelectorAll('#black-equation [data-card-id]')].every(card => {
          const rect = card.getBoundingClientRect();
          return rect.top >= area.top && rect.bottom <= hintRect.top && rect.left >= area.left && rect.right <= area.right;
        });
        const handsFit = ['white', 'black'].every(side => {
          const seat = document.querySelector(`#${side}-area`).getBoundingClientRect();
          return [...document.querySelectorAll(`#${side}-hand [data-card-id]`)].every(card => {
            const rect = card.getBoundingClientRect();
            return rect.top >= seat.top && rect.bottom <= seat.bottom && rect.left >= seat.left && rect.right <= seat.right;
          });
        });
        const headersClear = ['white', 'black'].every(side => {
          const labels = [...document.querySelectorAll(`#${side}-label, #${side}-turn-status`)].map(label => label.getBoundingClientRect());
          return [...document.querySelectorAll(`#${side}-hand [data-card-id]`)].every(card => {
            const rect = card.getBoundingClientRect();
            return labels.every(label => rect.bottom <= label.top || rect.top >= label.bottom || rect.right <= label.left || rect.left >= label.right);
          });
        });
        return {
          hintInsidePlayArea: hintRect.top >= area.top && hintRect.bottom <= area.bottom && hintRect.left >= area.left && hintRect.right <= area.right,
          hintBelowPlayedCards: hintRect.top >= playedCards.bottom,
          hintClearOfControls,
          playedCardsFit,
          textFits: hint.scrollWidth <= hint.clientWidth && hint.scrollHeight <= hint.clientHeight,
          handsFit,
          headersClear,
          noPageOverflow: document.body.scrollHeight <= innerHeight && document.body.scrollWidth <= innerWidth
        };
      });
      expect(layout, `${viewport.width}x${viewport.height}, ${language}`).toEqual({
        hintInsidePlayArea: true,
        hintBelowPlayedCards: true,
        hintClearOfControls: true,
        playedCardsFit: true,
        textFits: true,
        handsFit: true,
        headersClear: true,
        noPageOverflow: true
      });
      await page.screenshot({ path: testInfo.outputPath(`play-hint-${viewport.width}-${language}.png`) });
    }
  }
});

test('animates a card exchange and resolves it into the correct zones', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  await page.goto('/math-duel/index.html');

  await expect(page.locator('#black-actions [data-role="main-btn"]')).toBeDisabled();

  await page.locator('[data-card-id="b1"]').click();
  await expect(page.locator('#black-equation [data-role="stage-hand-cards"] [data-card-id="b1"]')).toBeVisible({ timeout: 2000 });
  await page.locator('[data-card-id="b5"]').click();
  await expect(page.locator('#black-equation [data-role="stage-hand-cards"] [data-card-id="b5"]')).toBeVisible({ timeout: 2000 });
  await page.locator('[data-card-id="w9"]').click();
  await expect(page.locator('#black-equation [data-role="stage-center-cards"] [data-card-id="w9"]')).toBeVisible({ timeout: 2000 });
  await page.locator('#black-actions [data-op="+"]').click();

  await expect(page.locator('#black-actions [data-role="main-btn"]')).toBeEnabled();
  await expect(page.locator('#black-equation [data-role="move-preview"] .equation-line')).toHaveAttribute('data-equation', '1 + 5 = 6');
  await expect(page.locator('#black-equation [data-role="stage-center-cards"] .card-face-number.is-transformed')).toBeVisible();

  await page.locator('#black-actions [data-role="main-btn"]').click();
  await expect(page.locator('#status-banner')).toContainText('行動結算中', { timeout: 1000 });
  await expect(page.locator('#black-actions [data-role="main-btn"]')).toBeHidden();

  await expect(page.locator('#center-cards [data-card-id="b1"]')).toBeVisible({ timeout: 7000 });
  await expect(page.locator('#center-cards [data-card-id="b5"]')).toBeVisible({ timeout: 7000 });
  await expect(page.locator('#black-hand [data-card-id="w9"]')).toBeVisible({ timeout: 7000 });
  await expect(page.locator('#black-equation [data-role="stage-hand-cards"] [data-card-id="b1"]')).toHaveCount(1);
  await expect(page.locator('#history-area')).toBeHidden();
  await expect(page.locator('#white-area')).toHaveClass(/border-blue-500/);
});

test('shows the division symbol consistently while selecting and resolving a move', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  await page.goto('/math-duel/index.html');

  await page.locator('#black-hand [data-card-id="b9"]').click();
  await page.locator('#black-hand [data-card-id="b1"]').click();
  await page.locator('#black-actions [data-op="/"]').click();
  await expect(page.locator('#black-equation [data-role="stage-operator-symbol"]')).toHaveText('÷');

  await page.locator('#center-cards [data-card-id="w9"]').click();
  const division = page.locator('#black-equation .operand-divider');
  await expect(division).toHaveText('÷');
  const preview = page.locator('#black-equation [data-role="move-preview"] .equation-line');
  await expect(preview).toContainText('÷');

  await page.locator('#black-actions [data-role="main-btn"]').click();
  await expect(page.locator('#status-banner')).toContainText('行動結算中', { timeout: 1000 });
  await expect(page.locator('#black-equation [data-role="move-preview"]')).toHaveClass(/is-resolving/);
  await expect(preview).toContainText('÷');
  await expect(division).toHaveText('÷');

  await expect(page.locator('body')).toHaveClass(/is-white-turn/, { timeout: 7000 });
  await expect(page.locator('#black-equation .operand-divider')).toHaveText('÷');
});

test('does not mirror active control highlights into the opponent action zone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  await page.goto('/math-duel/index.html');

  await page.locator('#black-hand [data-card-id="b1"]').click();
  await expect(page.locator('#black-equation [data-role="stage-hand-cards"] [data-card-id="b1"]')).toBeVisible({ timeout: 2000 });
  await page.locator('#black-hand [data-card-id="b5"]').click();
  await expect(page.locator('#black-equation [data-role="stage-hand-cards"] [data-card-id="b5"]')).toBeVisible({ timeout: 2000 });
  await page.locator('#center-cards [data-card-id="w9"]').click();
  await expect(page.locator('#black-equation [data-role="stage-center-cards"] [data-card-id="w9"]')).toBeVisible({ timeout: 2000 });
  await page.locator('#black-actions [data-op="+"]').click();

  await expect(page.locator('#black-actions [data-op="+"]')).toHaveClass(/bg-blue-600/);
  await expect(page.locator('#white-actions [data-op="+"]')).not.toHaveClass(/bg-blue-600/);
  await expect(page.locator('#black-actions [data-role="main-btn"]')).toHaveClass(/bg-blue-600/);
  await expect(page.locator('#white-actions [data-role="main-btn"]')).not.toHaveClass(/bg-blue-600/);
  await expect(page.locator('#white-actions [data-role="main-btn"]')).toBeDisabled();
});

test('anchors deselection animation to the live card when history repeats its id', async ({ page }) => {
  await page.addInitScript(() => {
    const card = (id, val, color) => ({ id, val, color });
    const w1 = card('w1', 1, 'w');
    const w2 = card('w2', 2, 'w');
    const w3 = card('w3', 3, 'w');
    const b3 = card('b3', 3, 'b');
    localStorage.setItem('mathDuelLang', 'zh');
    localStorage.setItem('mathDuelState_v1.6.3', JSON.stringify({
      mode: 'PVP',
      ruleMode: 'CLASSIC',
      turn: 'BLACK',
      aiSide: null,
      aiColor: null,
      playerColor: null,
      state: 'PLAYING',
      winner: null,
      blackHand: Array.from({ length: 9 }, (_, i) => card(`b${i + 1}`, i + 1, 'b')),
      whiteHand: [w3, ...Array.from({ length: 5 }, (_, i) => card(`w${i + 4}`, i + 4, 'w')), b3],
      center: [w1, w2],
      selections: { hand: [], center: [], operator: null },
      discardSelections: [],
      lastMove: {
        handCards: [w1, w2],
        centerCards: [b3],
        op: '+',
        turn: 'WHITE',
        witness: {
          success: true,
          op: '+',
          operator: '+',
          left: { cards: [w1], cardIds: ['w1'], digits: [1], value: 1, display: '1' },
          right: { cards: [w2], cardIds: ['w2'], digits: [2], value: 2, display: '2' },
          target: { cards: [b3], cardIds: ['b3'], digits: [3], value: 3, display: '3' },
          eq: '1 + 2 = 3'
        },
        eq: '1 + 2 = 3'
      },
      aiMoveInfo: null,
      movePreview: null,
      uiBusy: false,
      scores: { BLACK: 0, WHITE: 0 },
      winScore: 2
    }));
  });
  await page.goto('/math-duel/index.html');

  await expect(page.locator('#white-equation [data-role="stage-hand-cards"] [data-card-id="w1"]')).toBeVisible();
  await page.locator('#center-cards [data-card-id="w1"]').click();
  await expect(page.locator('#black-equation [data-role="stage-center-cards"] [data-card-id="w1"]')).toBeVisible();
  await expect(page.locator('#white-equation [data-role="stage-hand-cards"] [data-card-id="w1"]')).not.toHaveClass(/ring-/);
  await expect(page.locator('#card-motion-layer')).toHaveCount(1, { timeout: 1000 });
  await expect(page.locator('#card-motion-layer [data-card-id="w1"]')).toHaveCount(0, { timeout: 2000 });

  const liveCardBefore = await page.locator('#black-equation [data-role="stage-center-cards"] [data-card-id="w1"]').boundingBox();
  const historyCardBefore = await page.locator('#white-equation [data-role="stage-hand-cards"] [data-card-id="w1"]').boundingBox();
  await page.locator('#black-equation [data-role="stage-center-cards"] [data-card-id="w1"]').click();
  await expect(page.locator('#card-motion-layer [data-card-id="w1"]')).toBeVisible({ timeout: 1000 });

  const ghostOrigin = await page.locator('#card-motion-layer [data-card-id="w1"]').evaluate((element) => ({
    left: Number.parseFloat(element.style.left),
    top: Number.parseFloat(element.style.top)
  }));
  expect(ghostOrigin.left).toBeCloseTo(liveCardBefore.x, 0);
  expect(ghostOrigin.top).toBeCloseTo(liveCardBefore.y, 0);
  expect(Math.abs(ghostOrigin.left - historyCardBefore.x)).toBeGreaterThan(5);
});

test('reveals the AI plan in the play area before resolving it', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mathDuelLang', 'zh');
    localStorage.setItem('mathDuelState_v1.6.3', JSON.stringify({
      mode: 'AI_EASY',
      ruleMode: 'CLASSIC',
      turn: 'BLACK',
      aiSide: 'BLACK',
      aiColor: 'b',
      playerColor: 'w',
      state: 'PLAYING',
      winner: null,
      blackHand: Array.from({ length: 9 }, (_, i) => ({ id: `b${i + 1}`, val: i + 1, color: 'b' })),
      whiteHand: Array.from({ length: 8 }, (_, i) => ({ id: `w${i + 1}`, val: i + 1, color: 'w' })),
      center: [{ id: 'w9', val: 9, color: 'w' }],
      selections: { hand: [], center: [], operator: null },
      discardSelections: [],
      lastMove: null,
      aiMoveInfo: null,
      movePreview: null,
      uiBusy: false,
      scores: { BLACK: 0, WHITE: 0 },
      winScore: 2
    }));
  });
  await page.goto('/math-duel/index.html');

  await expect(page.locator('#status-banner')).toContainText('AI 的行動計畫', { timeout: 10000 });
  await expect(page.locator('#black-play-hint')).toBeHidden();
  await expect(page.locator('#white-play-hint')).toBeHidden();
  await expect(page.locator('#black-equation [data-role="stage-hand-cards"] [data-card-id]').first()).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#black-equation [data-role="stage-center-cards"] [data-card-id]').first()).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#black-actions [data-role="plan-continue-btn"]')).toBeVisible();
  await expect(page.locator('#status-banner')).toContainText('AI 的行動計畫');
  await expect(page.locator('#black-equation [data-role="move-preview"] .equation-line')).toHaveAttribute('data-equation', / = /);

  await page.locator('#black-actions [data-role="plan-continue-btn"]').click();
  await expect(page.locator('#status-banner')).toContainText('行動結算中', { timeout: 2000 });
});

test('keeps the full tabletop fixed inside a portrait phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  await page.goto('/math-duel/index.html');

  const layout = await page.evaluate(() => ({
    bodyHeight: document.body.scrollHeight,
    viewportHeight: window.innerHeight,
    boardBottom: document.querySelector('#game-board').getBoundingClientRect().bottom,
    tableTransform: getComputedStyle(document.querySelector('#table-surface')).transform,
    visibleCards: document.querySelectorAll('#white-hand [data-card-id], #black-hand [data-card-id], #center-cards [data-card-id]').length
  }));

  expect(layout.bodyHeight).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.boardBottom).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.tableTransform).toBe('none');
  expect(layout.visibleCards).toBe(18);
});

test('fits the tabletop under a short portrait viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  await page.goto('/math-duel/index.html');

  const layout = await page.evaluate(() => {
    const board = document.querySelector('#game-board').getBoundingClientRect();
    const white = document.querySelector('#white-area').getBoundingClientRect();
    const black = document.querySelector('#black-area').getBoundingClientRect();
    const handsFit = ['#white-hand', '#black-hand'].every((selector) => {
      const area = selector === '#white-hand' ? white : black;
      return [...document.querySelectorAll(`${selector} [data-card-id]`)].every((card) => {
        const rect = card.getBoundingClientRect();
        return rect.top >= area.top && rect.bottom <= area.bottom;
      });
    });
    return {
      bodyHeight: document.body.scrollHeight,
      viewportHeight: innerHeight,
      boardBottom: board.bottom,
      blackBottom: black.bottom,
      handsFit
    };
  });

  expect(layout.bodyHeight).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.boardBottom).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.blackBottom).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.handsFit).toBe(true);
});

test('keeps a no-scroll landscape tabletop with players across from each other', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 360 });
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  await page.goto('/math-duel/index.html');

  const layout = await page.evaluate(() => {
    const white = document.querySelector('#white-area').getBoundingClientRect();
    const play = document.querySelector('#table-surface').getBoundingClientRect();
    const black = document.querySelector('#black-area').getBoundingClientRect();
    const centerArea = document.querySelector('#center-area').getBoundingClientRect();
    const centerCard = document.querySelector('#center-cards [data-card-id]').getBoundingClientRect();
    const blackHand = document.querySelector('#black-hand').getBoundingClientRect();
    const blackLabel = document.querySelector('#black-label').getBoundingClientRect();
    const blackTurnStatus = document.querySelector('#black-turn-status').getBoundingClientRect();
    return {
      bodyWidth: document.body.scrollWidth,
      bodyHeight: document.body.scrollHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      ordered: white.bottom <= play.top && play.bottom <= black.top,
      centerOffset: Math.abs((centerCard.left + centerCard.width / 2) - (centerArea.left + centerArea.width / 2)),
      blackLabelOnLeft: blackLabel.left < blackHand.left + 40,
      blackTurnStatusOnRight: blackTurnStatus.right > blackHand.right - 80
    };
  });

  expect(layout.bodyWidth).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.bodyHeight).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.ordered).toBe(true);
  expect(layout.centerOffset).toBeLessThan(1);
  expect(layout.blackLabelOnLeft).toBe(true);
  expect(layout.blackTurnStatusOnRight).toBe(true);
});

test('rotates only equation contents toward white after the turn changes', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  await page.goto('/math-duel/index.html');

  await page.locator('#black-hand [data-card-id="b1"]').click();
  await page.locator('#black-hand [data-card-id="b5"]').click();
  await page.locator('#center-cards [data-card-id="w9"]').click();
  await page.locator('#black-actions [data-op="+"]').click();
  await page.locator('#black-actions [data-role="main-btn"]').click();

  await expect(page.locator('body')).toHaveClass(/is-white-turn/, { timeout: 4000 });
  await expect(page.locator('body')).toHaveClass(/is-turning/);
  await expect(page.locator('body')).not.toHaveClass(/is-turning/, { timeout: 2000 });

  const orientation = await page.evaluate(() => {
    const white = document.querySelector('#white-area').getBoundingClientRect();
    const black = document.querySelector('#black-area').getBoundingClientRect();
    const equationTransforms = [...document.querySelectorAll('.equation-zone .equation-content')].map(el => getComputedStyle(el).transform);
    return {
      equationTransforms,
      tableTransform: getComputedStyle(document.querySelector('#table-area')).transform,
      centerTransform: getComputedStyle(document.querySelector('#center-area')).transform,
      centerContentTransforms: ['#ui-center-label', '#center-cards'].map(selector => getComputedStyle(document.querySelector(selector)).transform),
      whiteActionTransform: getComputedStyle(document.querySelector('#white-actions .action-content')).transform,
      blackActionTransform: getComputedStyle(document.querySelector('#black-actions .action-content')).transform,
      centralZoneCount: document.querySelectorAll('#table-surface > *').length,
      whiteRemainsNearestWhitePlayer: white.top < black.top,
      titleTransform: getComputedStyle(document.querySelector('#ui-title')).transform,
      scrollHeight: document.body.scrollHeight,
      viewportHeight: innerHeight
    };
  });

  expect(orientation.equationTransforms.every(transform => transform !== 'none')).toBe(true);
  expect(orientation.tableTransform).toBe('none');
  expect(orientation.centerTransform).toBe('none');
  expect(orientation.centerContentTransforms.every(transform => transform !== 'none')).toBe(true);
  expect(orientation.whiteActionTransform).not.toBe('none');
  expect(orientation.blackActionTransform).toBe('none');
  expect(orientation.centralZoneCount).toBe(5);
  expect(orientation.whiteRemainsNearestWhitePlayer).toBe(true);
  expect(orientation.titleTransform).toBe('none');
  expect(orientation.scrollHeight).toBeLessThanOrEqual(orientation.viewportHeight);
});
