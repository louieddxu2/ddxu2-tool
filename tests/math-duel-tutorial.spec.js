import { test, expect } from '@playwright/test';

const errors = new WeakMap();
const next = page => page.locator('#tutorial-next');
const cue = page => page.locator('#tutorial-copy');
const send = page => page.locator('#black-actions [data-role="main-btn"]');
const hand = (page, id) => page.locator(`#black-hand [data-card-id="${id}"]`);
const field = (page, id) => page.locator(`#center-cards [data-card-id="${id}"]`);
const op = (page, operator) => page.locator(`#black-actions [data-op="${operator}"]`);

async function board(page) {
  return page.evaluate(() => ({
    turn: game.turn,
    action: gameSession.action,
    session: gameSession.id,
    state: game.state,
    center: game.center.map(card => card.id).sort(),
    hand: game.blackHand.map(card => card.id).sort(),
    last: game.lastMove?.eq
  }));
}

test.beforeEach(async ({ page }) => {
  const messages = [];
  errors.set(page, messages);
  page.on('pageerror', error => messages.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  await page.goto('/math-duel/');
});

test.afterEach(async ({ page }) => expect(errors.get(page)).toEqual([]));

async function start(page) {
  await page.locator('#welcome-start').click();
  await expect(cue(page)).toContainText('歡迎來到Math Duel');
  await next(page).click();
  await expect(cue(page)).toContainText('點擊你手牌中的1和8');
}

async function playOpening(page) {
  await start(page);
  await hand(page, 'b8').click();
  await hand(page, 'b1').click();
  await expect(cue(page)).toHaveText('點擊加法。');
  await op(page, '+').click();
  await field(page, 'w9').click();
  await expect(cue(page)).toContainText('1＋8＝9');
  await send(page).click();
  await expect(cue(page)).toContainText('此時場中央是1、8');
  expect((await board(page)).center).toEqual(['b1', 'b8']);
  await next(page).click();
  await expect(cue(page)).toContainText('對手使用1、2組成12');
  await expect(page.locator('#white-equation [data-role="move-preview"]')).toHaveText('12 + 6 = 18');
  await next(page).click();
  await expect(cue(page).locator('p')).toHaveText([
    '對手收下黑1、黑8到手上，而白1、2、6進到場中央。',
    '場中央只能容納2張牌，對手選擇保留白1、白2。'
  ]);
  await expect(cue(page).locator('strong')).toHaveText('場中央只能容納2張牌，');
  await page.locator('.utility-language').click();
  const keep = cue(page).locator('[data-line="opponentKeep"]');
  await expect(keep).toHaveJSProperty('innerText', 'Only two cards can stay in the center. Your opponent keeps white 1 and 2.');
  await expect(keep.locator('strong')).toHaveText('Only two cards can stay in the center.');
  await page.locator('.utility-language').click();
  expect((await board(page)).center).toEqual(['w1', 'w2', 'w6']);
  await expect(page.locator('.guide-spotlight[data-broad] .guide-spotlight-rings')).toHaveCSS('opacity', '0');
  await next(page).click();
  await expect(cue(page)).toContainText('畫面上方是對手剛才的算式');
  await expect(page.locator('#white-equation .play-stage-grid')).toHaveAttribute('data-tutorial-focus', 'observe');
  await expect(page.locator('#black-turn-status')).toHaveText('等待中');
  expect((await board(page)).center).toEqual(['w1', 'w2']);
  await next(page).click();
  await expect(cue(page)).toContainText('你的對手無法組成合法的運算');
  await next(page).click();
  await expect(cue(page)).toContainText('獲勝的方式有兩種');
  await expect(cue(page)).toContainText('在你回合結束時，你的手牌都是對方的顏色');
  await expect(cue(page).locator('ol li strong')).toHaveText([
    '你的對手無法組成合法的運算。', '在你回合結束時，你的手牌都是對方的顏色。'
  ]);
  await expect(cue(page).locator('ol')).toHaveCSS('list-style-type', 'decimal');
  await page.locator('#tutorial-back').click();
  await expect(cue(page)).not.toContainText('在你回合結束時');
  await next(page).click();
  await next(page).click();
  await expect(page.locator('#black-turn-status')).toHaveText('輪到你了');
}

async function playDivision(page) {
  await playOpening(page);
  await expect(cue(page)).toContainText('現在你仍有7張黑牌，只有1張白牌');
  const division = cue(page).locator('[data-line="division"] .tutorial-equation');
  await expect(division).toHaveText('72÷36＝2');
  await expect(division).toHaveCSS('white-space', 'nowrap');
  for (const id of ['b7', 'b2', 'b6', 'b3']) await hand(page, id).click();
  await op(page, '/').click();
  await field(page, 'w2').click();
  await expect(page.locator('#black-equation [data-role="move-preview"]')).toHaveText('72 ÷ 36 = 2');
  const equationFits = await page.locator('#black-equation').evaluate(equation => {
    const bounds = equation.getBoundingClientRect();
    return [...equation.querySelectorAll('[data-card-id]')].every(card => {
      const rect = card.getBoundingClientRect();
      return rect.left >= bounds.left && rect.right <= bounds.right;
    });
  });
  expect(equationFits).toBe(true);
  await expect(cue(page)).toContainText('取回場中央1～2張牌');
  await send(page).click();
  await expect(cue(page)).toHaveText('你拿到了白2，消耗了黑2、3、6、7。');
  expect((await board(page)).center).toEqual(['b2', 'b3', 'b6', 'b7', 'w1']);
  await next(page).click();
  await expect(cue(page)).toContainText('點選你要留的兩張後');
}

for (const flipped of [true, false]) {
  test(`continues the same game after ${flipped ? 'the black 6 demonstration' : 'the ordinary novice AI turn'}`, async ({ page }, testInfo) => {
    if (flipped) await page.emulateMedia({ reducedMotion: 'no-preference' });
    await playDivision(page);
    const { session } = await board(page);
    await field(page, 'w1').click();
    await field(page, flipped ? 'b6' : 'b7').click();
    await send(page).click();
    if (flipped) {
      await expect(cue(page)).toContainText('你留下了6！');
      await expect(cue(page).locator('strong')).toHaveText('在這遊戲中，6可以轉過來當9使用！反之亦然。');
      await expect(field(page, 'b6')).toHaveAttribute('data-tutorial-focus', 'observe');
      expect((await board(page)).center).toEqual(['b6', 'w1']);
      await next(page).click();
      await expect(cue(page)).toHaveText('對手用4＋5＝9（你的黑6轉過來的）');
      await expect(page.locator('#white-equation [data-role="stage-center-cards"] [data-card-id="b6"]')).toHaveAttribute('data-effective-value', '9');
      await expect(next(page)).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('black-six-as-nine.png') });
      await next(page).click();
      await expect(cue(page)).toHaveText('教學就到這裡～輪到你了，想辦法獲勝吧！');
      expect((await board(page)).center).toEqual(['w4', 'w5']);
    } else {
      await expect(cue(page)).toContainText('對手出完牌，又輪到你了', { timeout: 12000 });
      await expect(cue(page).locator('p')).toHaveText([
        '對手出完牌，又輪到你了。',
        '最後一個小規則：',
        '數字6可以轉過來當作9使用，反之亦然。',
        '有需要的話就用用看吧，教學就到這邊～'
      ]);
      await expect(cue(page).locator('strong')).toHaveText('數字6可以轉過來當作9使用，反之亦然。');
      await expect(cue(page).locator('strong')).toHaveCSS('font-weight', '700');
      await expect(hand(page, 'w9')).toHaveAttribute('data-tutorial-focus', 'observe');
      expect((await board(page)).last).toBeTruthy();
    }
    const before = await board(page);
    expect(before).toMatchObject({ session, action: 4, turn: 'BLACK', state: 'PLAYING', hand: ['b4', 'b5', 'b9', 'w2', 'w9'] });
    await next(page).click();
    const review = page.locator('#tutorial-panel');
    await expect(review).toHaveAttribute('data-mode', 'review');
    await expect(page.locator('#tutorial-close')).toBeVisible();
    await expect(cue(page).locator('p')).toHaveText([
      '你可以繼續完成此局，或點選右邊按鈕，',
      '切換成同機雙人對戰，或挑戰更強大的AI對手。',
      '勝利條件：'
    ]);
    await expect(cue(page).getByRole('listitem')).toHaveText(['讓對手無法運算。', '運算完後手牌中都是對手的顏色。']);
    await expect(cue(page).locator('ol')).toHaveCSS('list-style-type', 'decimal');
    await page.screenshot({ path: testInfo.outputPath('handoff.png') });
    expect(await board(page)).toEqual(before);
    expect(await page.evaluate(() => MathDuelTutorial.readPreferences(localStorage).completed)).toBe(true);
    if (flipped) {
      await hand(page, 'b4').click();
      await expect(page.locator('#card-motion-layer [data-card-id="b4"]')).toBeVisible();
      await expect(review).toHaveAttribute('data-mode', 'review');
    } else {
      await page.locator('.utility-rules').click();
      await page.locator('#modal-close-btn').click();
      await expect(review).toHaveAttribute('data-mode', 'review');
      await op(page, '-').click();
    }
    await expect(review).toHaveAttribute('data-mode', 'summary');
    await expect(cue(page).locator('[data-line]')).toHaveText([
      '勝利條件：', '讓對手無法運算。', '運算完後手牌中都是對手的顏色。'
    ]);
    await expect(cue(page).locator('ol li strong')).toHaveText(['讓對手無法運算。', '運算完後手牌中都是對手的顏色。']);
    await expect(cue(page).locator('ol')).toHaveCSS('list-style-type', 'decimal');
    const closeReview = page.locator('#tutorial-close');
    await expect(closeReview).toBeVisible();
    await expect(closeReview).toHaveCSS('pointer-events', 'auto');
    await expect(review).toHaveCSS('pointer-events', 'none');
    const viewport = page.viewportSize();
    const compact = viewport.width < viewport.height ? { width: 320, height: 480 } : { width: 667, height: 320 };
    for (const size of [compact, viewport]) {
      await page.setViewportSize(size);
      await expect.poll(() => review.evaluate(panel => {
        const note = panel.getBoundingClientRect();
        if (note.left < 0 || note.right > innerWidth || note.top < 0 || note.bottom > innerHeight) return ['viewport'];
        return [...document.querySelectorAll(
          '#game-board [data-card-id], .action-zone button, .utility-rail .table-icon, ' +
          '#white-label, #black-label, #ui-center-label, .player-turn-status'
        )]
          .filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden')
          .flatMap(element => {
            const rect = element.getBoundingClientRect();
            const width = Math.min(rect.right, note.right) - Math.max(rect.left, note.left);
            const height = Math.min(rect.bottom, note.bottom) - Math.max(rect.top, note.top);
            return width > 0.5 && height > 0.5 ? [element.dataset.cardId || element.id || element.textContent.trim()] : [];
          });
      }), { message: `Overlaps at ${size.width} × ${size.height}` }).toEqual([]);
    }
    await page.screenshot({ path: testInfo.outputPath('win-conditions-note.png'), scale: 'css' });
    expect(await board(page)).toEqual(before);
    if (flipped) {
      await expect(page.locator('#black-equation [data-role="stage-hand-cards"] [data-card-id="b4"]')).toBeVisible();
      await hand(page, 'b9').click();
      await op(page, '-').click();
      await field(page, 'w5').click();
      await send(page).click();
      await expect(send(page)).toHaveText('確認保留 (0/2)');
      await field(page, 'b4').click();
      await field(page, 'b9').click();
      await send(page).click();
      await expect.poll(() => board(page)).toMatchObject({ session, action: 5, last: '9 - 4 = 5' });
      await expect(review).toHaveAttribute('data-mode', 'summary');
    }
    await closeReview.click();
    await expect(review).toBeHidden();
    expect((await board(page)).session).toBe(session);
  });
}

test('keeps the old prompt in place until the hand and AI cards arrive', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await start(page);
  const panel = page.locator('#tutorial-panel');
  const movingCards = page.locator('#card-motion-layer [data-card-id]');
  await hand(page, 'b8').click();
  await expect(page.locator('#card-motion-layer [data-card-id="b8"]')).toBeVisible();
  await expect(movingCards).toHaveCount(0);
  const handPrompt = await panel.boundingBox();
  await hand(page, 'b1').click();
  await expect(page.locator('#card-motion-layer [data-card-id="b1"]')).toBeVisible();
  await expect(cue(page).locator('[data-line="firstHand"]')).toBeVisible();
  expect(await panel.boundingBox()).toEqual(handPrompt);
  await expect(cue(page).locator('[data-line="firstOperator"]')).toBeVisible();
  await expect(movingCards).toHaveCount(0);

  await op(page, '+').click();
  await field(page, 'w9').click();
  await expect(cue(page).locator('[data-line="send"]')).toBeVisible();
  await send(page).click();
  await expect(cue(page).locator('[data-line="opponentTurn"]')).toBeVisible();
  const exchangePrompt = await panel.boundingBox();
  await next(page).click();
  await expect(movingCards).toHaveCount(5);
  await expect(cue(page).locator('[data-line="opponentTurn"]')).toBeVisible();
  expect(await panel.boundingBox()).toEqual(exchangePrompt);
  await expect(next(page)).toBeHidden();
  await expect(cue(page).locator('[data-line="opponentEquation"]')).toBeVisible();
  await expect(next(page)).toBeVisible();
  await expect(movingCards).toHaveCount(0);
});

test('leaves the opening intact when skipping and offers replay from rules', async ({ page }) => {
  await start(page);
  await page.locator('.utility-rules').click();
  await page.locator('#rules-skip-tutorial').click();
  await expect(page.locator('#tutorial-panel')).toBeHidden();
  expect(await board(page)).toMatchObject({ turn: 'BLACK', action: 0, center: ['w9'] });
  expect(await page.evaluate(() => MathDuelTutorial.readPreferences(localStorage).completed)).toBe(false);
  await page.locator('.utility-rules').click();
  await page.locator('#rules-start-tutorial').click();
  await expect(cue(page)).toContainText('歡迎來到Math Duel');
});

test('releases a held turn exactly once when skipping an AI preview', async ({ page }) => {
  await start(page);
  await hand(page, 'b1').click();
  await hand(page, 'b8').click();
  await op(page, '+').click();
  await field(page, 'w9').click();
  await send(page).click();
  await next(page).click();
  await expect(cue(page)).toContainText('再加上一張6');
  await page.locator('.utility-rules').click();
  await page.locator('#rules-skip-tutorial').click();
  await expect(page.locator('#tutorial-panel')).toBeHidden();
  await expect.poll(() => board(page)).toMatchObject({ action: 2, turn: 'BLACK', center: ['w1', 'w2'] });
});

test('keeps the welcome preference after reload and allows manual replay', async ({ page }) => {
  await page.locator('#welcome-dont-show').check();
  await page.locator('#welcome-play').click();
  await page.reload();
  await expect(page.locator('#welcome-modal')).toBeHidden();
  await page.locator('.utility-rules').click();
  await page.locator('#rules-start-tutorial').click();
  await expect(cue(page)).toContainText('歡迎來到Math Duel');
});

test('lets players undo a legal move that differs from the demonstration', async ({ page }) => {
  await start(page);
  await hand(page, 'b2').click();
  await hand(page, 'b7').click();
  await op(page, '+').click();
  await field(page, 'w9').click();
  await send(page).click();
  await expect(cue(page)).toContainText('取消選取');
  await page.locator('#black-equation [data-role="stage-hand-cards"] [data-card-id="b2"]').click();
  await expect(hand(page, 'b2')).toBeVisible();
  expect((await board(page)).action).toBe(0);
});

test('restarts a held lesson without releasing the old AI plan', async ({ page }) => {
  await start(page);
  await hand(page, 'b1').click();
  await hand(page, 'b8').click();
  await op(page, '+').click();
  await field(page, 'w9').click();
  await send(page).click();
  await expect(cue(page)).toContainText('此時場中央是1、8');
  const oldSession = (await board(page)).session;
  await page.locator('.utility-reset').click();
  await page.locator('#notice-ok').click();
  await expect(cue(page)).toContainText('歡迎來到Math Duel');
  expect(await board(page)).toMatchObject({ session: oldSession + 1, action: 0, turn: 'BLACK', center: ['w9'] });
});
