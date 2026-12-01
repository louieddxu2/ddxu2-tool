import { test, expect } from '@playwright/test';

const panel = page => page.locator('#tutorial-panel');
const next = page => page.locator('#tutorial-next');
const spotlight = page => page.locator('.guide-spotlight');

async function expectReadable(page) {
  const geometry = await page.evaluate(() => {
    const { innerWidth, innerHeight } = window;
    const panel = document.querySelector('#tutorial-panel');
    const copy = document.querySelector('#tutorial-copy');
    const rect = panel.getBoundingClientRect();
    const protectedElements = [
      ...document.querySelectorAll('#game-board [data-card-id], [data-tutorial-focus]:not(.hand-grid, #center-cards, .play-stage-grid), .utility-rail .table-icon'),
      ...(!tutorialGate ? document.querySelectorAll('.action-zone.is-active button:not(:disabled)') : [])
    ];
    const protectedBoxes = protectedElements.filter(element => element.getClientRects().length)
      .map(element => element.getBoundingClientRect());
    return {
      onScreen: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
      textFits: copy.scrollWidth <= copy.clientWidth + 1 && copy.scrollHeight <= copy.clientHeight + 1,
      targetsUncovered: protectedBoxes.every(box =>
        box.bottom <= rect.top || box.top >= rect.bottom || box.right <= rect.left || box.left >= rect.right)
    };
  });
  expect(geometry).toEqual({ onScreen: true, textFits: true, targetsUncovered: true });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('mathDuelLang', 'zh'));
  await page.goto('/math-duel/');
  await page.locator('#welcome-start').click();
});

test('keeps the full prompt readable in each language and adapts its spotlight to resizing', async ({ page }, testInfo) => {
  for (const viewport of [{ width: 320, height: 480 }, { width: 667, height: 320 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    await expect(spotlight(page)).toHaveAttribute('data-mode', 'observe');
    await expect(spotlight(page).locator('svg')).toHaveAttribute('viewBox', `0 0 ${viewport.width} ${viewport.height}`);
    await expect(panel(page)).toContainText('白9一開始就在場中央');
    await expect(panel(page).locator('[data-line="welcome"]')).toHaveJSProperty(
      'innerText', '歡迎來到Math Duel～\n這是一款兩人對戰的數字運算卡牌遊戲。'
    );
    await expect(panel(page).locator('[data-line="welcome"] + [data-line="setup"]')).toHaveCSS('display', 'block');
    await expect(panel(page).locator('[data-line="setup"] strong')).toContainText('白9一開始就在場中央');
    await expectReadable(page);
    await page.locator('.utility-language').click();
    await expect(panel(page).locator('[data-line="setup"] strong')).toContainText('White’s 9 starts in the center.');
    await expectReadable(page);
    await page.locator('.utility-language').click();
  }
  await testInfo.attach('tutorial-opening', { body: await page.screenshot(), contentType: 'image/png' });
});

test('moves the action highlight from hand cards to operator, field and send', async ({ page }) => {
  await next(page).click();
  const b1 = page.locator('#black-hand [data-card-id="b1"]');
  const b8 = page.locator('#black-hand [data-card-id="b8"]');
  await expect(b1).toHaveAttribute('data-tutorial-focus', 'tap');
  await expect(b8).toHaveAttribute('data-tutorial-focus', 'tap');
  await expect(spotlight(page)).toHaveAttribute('data-target-count', '2');
  const handPrompt = await panel(page).boundingBox();
  await expectReadable(page);
  await b1.click();
  await expect(spotlight(page)).toHaveAttribute('data-target-count', '1');
  await b8.click();
  const plus = page.locator('#black-actions [data-op="+"]');
  await expect(plus).toHaveAttribute('data-tutorial-focus', 'tap');
  await plus.click();
  const center = page.locator('#center-cards [data-card-id="w9"]');
  await expect(center).toHaveAttribute('data-tutorial-focus', 'tap');
  const fieldPrompt = await panel(page).boundingBox();
  expect(Math.hypot(fieldPrompt.x - handPrompt.x, fieldPrompt.y - handPrompt.y)).toBeGreaterThan(24);
  await center.click();
  await expect(page.locator('#black-actions [data-role="main-btn"]')).toHaveAttribute('data-tutorial-focus', 'tap');
  await expectReadable(page);
  expect(await spotlight(page).evaluate(element => getComputedStyle(element).pointerEvents)).toBe('none');
});

test('keeps the three tabletop regions the same size and position with or without dialogue', async ({ page }) => {
  const regionBounds = () => page.locator('#white-area, #table-area, #black-area').evaluateAll(regions =>
    regions.map(region => region.getBoundingClientRect().toJSON()));
  const withPrompt = await regionBounds();
  await expect(panel(page)).toHaveCSS('position', 'fixed');
  await page.locator('.utility-rules').click();
  await page.locator('#rules-skip-tutorial').click();
  await expect(panel(page)).toBeHidden();
  expect(await regionBounds()).toEqual(withPrompt);
});

test('clears its visual cues while rules are open and restores them on close', async ({ page }) => {
  await expect(spotlight(page)).toBeVisible();
  await page.locator('.utility-rules').click();
  await expect(spotlight(page)).toBeHidden();
  await expect(page.locator('#modal-close-btn')).toBeVisible();
  await page.locator('#modal-close-btn').click();
  await expect(spotlight(page)).toBeVisible();
  await expect(panel(page)).toContainText('歡迎來到Math Duel');
});

test('the reusable spotlight preserves the cards and game state when disposed', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const state = JSON.stringify(game);
    const card = document.querySelector('#black-hand [data-card-id="b1"]');
    const parent = card.parentElement;
    const guide = GuideSpotlight.create();
    guide.update({ hint: document.getElementById('tutorial-panel'), targets: [card] });
    await new Promise(resolve => requestAnimationFrame(resolve));
    const masks = [...document.querySelectorAll('.guide-spotlight mask')].map(mask => mask.id);
    guide.destroy();
    return {
      changed: JSON.stringify(game) !== state || card.parentElement !== parent,
      uniqueMasks: new Set(masks).size === masks.length,
      overlays: document.querySelectorAll('.guide-spotlight').length
    };
  });
  expect(result).toEqual({ changed: false, uniqueMasks: true, overlays: 1 });
});
