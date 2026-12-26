'use strict';
const { test, expect } = require('@playwright/test');
const { groups } = require('../lib/calculators');

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});
const solve = async (page, id) => {
  await page.goto(`/calculators/${id}`);
  await page.click('#example');
  await page.click('#calculate');
  await expect(page.locator('.big')).toBeVisible();
};

test('starts blank, points out missing values, calculates, then clears', async ({ page }) => {
  await page.goto('/calculators/bearing-capacity');
  await expect(page.locator('#output')).toBeHidden();
  await expect(page.locator('#f-B')).toHaveValue('');
  await page.click('#calculate');
  await expect(page.locator('#f-B-error')).toBeVisible();
  await expect(page.locator('#output')).toBeHidden();
  await page.click('#example');
  await page.click('#calculate');
  const answer = page.locator('.big .num');
  await expect(answer).toHaveText('521.60261');
  await page.fill('#f-B', '3');
  await expect(answer).not.toHaveText('521.60261');
  await page.click('#reset');
  await expect(page.locator('#output')).toBeHidden();
  await expect(page.locator('#f-B')).toHaveValue('');
});

for (const support of ['works', 'is missing', 'is reported but does nothing']) {
  test(`pop-ups close on a press outside when closedby ${support}`, async ({ page }) => {
    await page.addInitScript((mode) => {
      if (mode === 'works') return;
      if (mode === 'is missing') delete HTMLDialogElement.prototype.closedBy;
      addEventListener('DOMContentLoaded', () => document.querySelectorAll('dialog').forEach((d) => d.removeAttribute('closedby')));
    }, support);
    await solve(page, 'bearing-capacity');
    for (const [open, box] of [['.info >> nth=2', '#info'], ['#about-open', '#about'], ['#save', '#save-box'], ['#print', '#report']]) {
      for (const side of ['left', 'top', 'bottom']) {
        await page.locator(open).click();
        await expect(page.locator(box)).toBeVisible();
        const r = await page.locator(box).boundingBox();
        const at = { left: [r.x - 20, r.y + 20], top: [r.x + 40, r.y - 12], bottom: [r.x + 40, r.y + r.height + 12] }[side];
        await page.mouse.click(...at);
        await expect(page.locator(box)).toBeHidden();
      }
      // Pressing inside, or dragging from inside to outside, keeps it open.
      await page.locator(open).click();
      const r = await page.locator(box).boundingBox();
      await page.mouse.move(r.x + 8, r.y + 12);
      await page.mouse.down();
      await page.mouse.move(r.x - 30, r.y + 12);
      await page.mouse.up();
      await page.mouse.click(r.x + 8, r.y + 12);
      await expect(page.locator(box)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator(box)).toBeHidden();
    }
  });
}

test('saves, reopens and deletes a calculation', async ({ page }) => {
  await solve(page, 'pile-group');
  const answer = await page.locator('.big .num').innerText();
  await page.click('#save');
  await page.fill('#save-name', 'Pier <b>2</b>');
  await page.keyboard.press('Enter');
  await expect(page.locator('#save')).toHaveText('Saved');
  await page.goto('/');
  await page.getByRole('link', { name: 'Pier <b>2</b>' }).click();
  await expect(page.locator('.big .num')).toHaveText(answer);
  await page.goto('/');
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /^Delete Pier/ }).click();
  await expect(page.locator('#saved')).toBeHidden();
});

test('passes a result on and waits for the other values', async ({ page }) => {
  await solve(page, 'footing-size');
  await page.locator('#decimals').fill('0');
  await page.locator('#next-list a').first().click();
  await expect(page).toHaveURL(/bearing-capacity/);
  await expect(page.locator('#f-B')).toHaveValue(/^1\.29\d+$/);
  await expect(page.locator('#from')).toContainText('Footing size');
  await expect(page.locator('#output')).toBeHidden();
});

test('compares two cases', async ({ page }) => {
  await solve(page, 'retaining-wall');
  await page.click('#keep');
  await page.fill('#f-B', '4');
  await expect(page.locator('#kept-table')).toContainText('Base width');
  await expect(page.locator('#kept-table')).toContainText('3.2 m');
  await page.click('#kept-clear');
  await expect(page.locator('#kept')).toBeHidden();
});

test('prints with the report details', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => { window.printed = true; }; });
  await solve(page, 'slip-circle');
  await page.click('#print');
  await page.fill('#report-project', 'Hill road');
  await page.locator('#report-form .main').click();
  await expect.poll(() => page.evaluate(() => window.printed)).toBe(true);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#report-head')).toContainText('Hill road');
});

test('units convert there and back, and 30 decimals show', async ({ page }) => {
  await solve(page, 'rectangular-load');
  await page.getByRole('radio', { name: 'Imperial' }).check();
  await expect(page.locator('#f-q0')).not.toHaveValue('100');
  await page.getByRole('radio', { name: 'Metric' }).check();
  await expect(page.locator('#f-q0')).toHaveValue('100');
  await page.fill('#decimals', '30');
  await expect(page.locator('.big .num')).toHaveText(/\.\d{30}$/);
});

for (const width of [320, 390, 860, 1100, 1920]) {
  test(`no sideways scrolling at ${width} px`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: 850 });
    const check = async (where) => expect(await page.evaluate(() => document.documentElement.scrollWidth), where).toBeLessThanOrEqual(width);
    await page.goto('/');
    await check('home');
    for (const c of groups.flatMap((g) => g.items)) {
      await solve(page, c.id);
      await page.click('#keep');
      await check(c.id);
    }
  });
}
