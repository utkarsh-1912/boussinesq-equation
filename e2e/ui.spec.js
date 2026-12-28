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

const compare = async (page) => {
  await page.click('#actions-open');
  await page.click('#keep');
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
  await compare(page);
  await page.fill('#f-B', '4');
  await expect(page.locator('#kept-table')).toContainText('Base width');
  await expect(page.locator('#kept-table')).toContainText('3.2 m');
  await page.click('#kept-clear');
  await expect(page.locator('#kept')).toBeHidden();
});

test('the print form fills itself in and uses our logo until another is chosen', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => { window.printed = (window.printed || 0) + 1; }; });
  const open = async (id) => { await page.goto(`/calculators/${id}`); await page.click('#example'); await page.locator('#calculate, #form button.main').first().click(); await page.click('#print'); }, value = (k) => page.inputValue(`#report-${k}`);
  await page.setViewportSize({ width: 1500, height: 690 });
  await open('circular-load');
  expect([await value('project'), await value('number'), await value('revision')]).toEqual(['Circular load', 'C-001', 'A']);
  expect(await page.locator('#report').evaluate((d) => d.scrollHeight - d.clientHeight)).toBeLessThanOrEqual(0);
  expect(await page.locator('#logo-image').evaluate((i) => i.naturalWidth > 0 && i.getAttribute('src'))).toBe('/logo.svg');
  await page.fill('#report-author', 'R. Rao'); await page.fill('#report-checked', 'S. Iyer');
  await page.locator('#report-form .main').click();
  await expect.poll(() => page.evaluate(() => window.printed)).toBe(1);
  await expect(page.locator('#report-head img')).toHaveAttribute('src', '/logo.svg');
  await page.click('#print');
  expect([await value('number'), await value('checked')]).toEqual(['C-001', 'S. Iyer']);
  await page.click('#logo-remove'); await page.locator('#report-form .main').click();
  // Another calculation takes the next number, and has not been checked by anyone yet.
  await open('strip-load');
  expect([await value('project'), await value('number'), await value('author'), await value('checked')]).toEqual(['Strip load', 'C-002', 'R. Rao', '']);
  await expect(page.locator('#logo-image')).toBeHidden();
  await page.click('#logo-ours');
  await expect(page.locator('#logo-image')).toBeVisible();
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

test('the loader shows for slow answers and page changes only', async ({ page }) => {
  await solve(page, 'point-load');
  await expect(page.locator('#loader')).toBeHidden();
  const slow = async (route) => { await new Promise((ok) => { setTimeout(ok, 900); }); await route.continue(); };
  await page.route('**/api/calculate/**', slow);
  await page.click('#calculate');
  await expect(page.locator('#loader')).toContainText('Calculating');
  // The whole page is grey behind it.
  const veil = await page.locator('#loader').evaluate((n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.width - document.body.getBoundingClientRect().width, r.height - document.documentElement.clientHeight].map(Math.round); });
  expect(veil).toEqual([0, 0, 0, 0]);
  await expect(page.locator('#loader')).toBeHidden();
  await page.click('#calculate');
  await page.locator('#loader').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#loader')).toBeHidden();
  await expect(page.locator('#status')).toContainText('Cancelled');
  // While typing, only the results turn grey.
  await page.fill('#f-Q', '900');
  await expect(page.locator('#output')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#loader')).toBeHidden();
  await expect(page.locator('#output')).not.toHaveAttribute('aria-busy', 'true');
  // Clearing the form in the middle of a calculation also puts it away.
  await page.fill('#f-Q', '800');
  await expect(page.locator('#output')).toHaveAttribute('aria-busy', 'true');
  await page.click('#reset');
  await expect(page.locator('#loader')).toBeHidden();
  await page.route('**/terms', slow);
  // The page is replaced as soon as the next one arrives, so it keeps its own record of the loader.
  await page.evaluate(() => {
    const text = document.getElementById('loader-text');
    new MutationObserver(() => { sessionStorage.loader = text.textContent; }).observe(text, { childList: true });
  });
  await page.getByRole('link', { name: 'Terms' }).click();
  await expect(page.getByRole('heading', { name: 'Terms of use' })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.loader)).toBe('Loading');
  await page.goBack();
  await expect(page.locator('#loader')).toBeHidden();
});

test('the privacy page deletes everything the app stored', async ({ page }) => {
  await solve(page, 'pile-group');
  await page.getByRole('radio', { name: 'Imperial' }).check();
  await page.fill('#decimals', '7');
  await page.click('#theme');
  await page.click('#save');
  await page.locator('#save-form .main').click();
  await page.evaluate(() => { window.print = () => {}; });
  await page.click('#print');
  await page.locator('#report-form .main').click();
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(['decimals', 'recent', 'report', 'saved', 'theme', 'units']);
  expect(await page.context().cookies()).toEqual([]);
  await page.goto('/privacy');
  page.on('dialog', (d) => d.accept());
  await page.click('#forget');
  await expect(page.locator('#forget-done')).toContainText('Deleted');
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test('footer text and links sit on one line', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto('/');
  const middles = await page.locator('.foot > p, .foot a').evaluateAll((all) => all.map((n) => { const r = n.getBoundingClientRect(); return r.top + r.height / 2; }));
  expect(middles).toHaveLength(5);
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(1);
});

test('the side list opens on the current group and can be searched', async ({ page }) => {
  await page.goto('/calculators/pile-group');
  await expect(page.locator('.side-group[open]')).toHaveCount(1);
  await page.fill('#side-find', 'slip');
  await expect(page.locator('.side-group li a:visible')).toHaveText(['Slip circle stability', 'Slope check to a design code']);
  await page.fill('#side-find', '');
  await expect(page.locator('.side-group[open]')).toHaveCount(1);
  await page.fill('#side-find', 'liquef');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/liquefaction/);
});

test('Calculate stays in view, and the focused input is not hidden behind it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/calculators/bearing-capacity');
  expect((await page.locator('.go').boundingBox()).height).toBeLessThan(90);
  await page.evaluate(() => document.getElementById('inputs-title').scrollIntoView());
  await expect(page.locator('#calculate')).toBeInViewport({ ratio: 1 });
  await page.focus('#f-B');
  for (let i = 0; i < 12; i++) {
    const [low, bar] = await page.evaluate(() => [document.activeElement.getBoundingClientRect().bottom, document.querySelector('.go').getBoundingClientRect().top]);
    if (await page.evaluate(() => Boolean(document.activeElement.dataset.path))) expect(low).toBeLessThanOrEqual(bar + 1);
    await page.keyboard.press('Tab');
  }
});

test('results are judged against their limits', async ({ page }) => {
  await solve(page, 'retaining-wall');
  await expect(page.locator('#primary .verdict')).toHaveText('Below 1.5');
  await page.fill('#f-B', '4');
  await expect(page.locator('#primary .verdict')).toHaveText('Meets 1.5');
  await page.fill('#f-qa', '50');
  await expect(page.locator('#results .verdict.low')).toHaveText('Above 50 kPa');
});

test('the drawing follows the inputs', async ({ page }) => {
  await page.goto('/calculators/retaining-wall');
  const base = page.locator('#drawing .dim[data-for="B"]');
  await expect(base).toHaveClass(/faint/);
  await page.fill('#f-B', '4');
  await expect(base).toHaveText(/B = 4 m/);
  await expect(base).toHaveClass(/hot/);
  await page.getByRole('radio', { name: 'Imperial' }).check();
  await expect(base).toHaveText(/B = 13\.12\d* ft/);
  await page.fill('#f-H', '123.4567');
  const [edge, frame] = await page.evaluate(() => [Math.max(...[...document.querySelectorAll('#drawing text')].map((t) => t.getBoundingClientRect().right)), document.getElementById('drawing').getBoundingClientRect().right]);
  expect(edge).toBeLessThanOrEqual(frame);
  await page.focus('#f-B');
  await page.locator('#drawing .dim[data-for="H"] text').click();
  await expect(page.locator('#f-H')).toBeFocused();
  // Odd values must never break it.
  for (const v of ['-', '0', '1e9', '0.0001', 'abc', '']) await page.fill('#f-H', v);
  await expect(page.locator('#drawing')).not.toContainText('NaN');
  expect(await page.locator('#drawing').innerHTML()).not.toMatch(/NaN|Infinity/);
});

for (const width of [320, 390, 860, 1100, 1920]) {
  test(`no sideways scrolling at ${width} px`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ reducedMotion: 'reduce' }); // layout only, so no waiting for fades
    await page.setViewportSize({ width, height: 850 });
    const check = async (where) => expect(await page.evaluate(() => document.documentElement.scrollWidth), where).toBeLessThanOrEqual(width);
    for (const path of ['/', '/terms', '/privacy']) {
      await page.goto(path);
      await check(path);
    }
    for (const c of groups.flatMap((g) => g.items)) {
      await solve(page, c.id);
      await compare(page);
      await check(c.id);
    }
  });
}

test('moves smoothly, and hardly at all when asked not to', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/calculators/point-load');
  const openInfo = async () => { await page.locator('.info').first().click(); return page.evaluate(() => getComputedStyle(document.getElementById('info')).transitionDuration.split(',')[0]); };
  expect(await openInfo()).toBe('0.2s');
  await page.keyboard.press('Escape');
  await expect(page.locator('#info')).toBeHidden();
  await page.click('#example');
  await page.click('#calculate');
  await expect(page.locator('#output')).toBeVisible();
  // A press in the middle of the fade counts.
  await page.evaluate(() => { document.getElementById('theme').click(); document.getElementById('theme').click(); });
  await page.click('#theme');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.click('#reset');
  await expect(page.locator('#output')).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await openInfo()).toBe('0.1s');
});

test('home: jump links, workflows and icon labels', async ({ page }) => {
  await page.goto('/');
  await page.fill('#find', 'liquefaction');
  await expect(page.locator('.flows')).toBeHidden();
  await expect(page.locator('.cards li:visible')).toHaveCount(1);
  await page.locator('.pills').getByRole('link', { name: 'Foundations' }).click();
  await expect(page.locator('#foundations')).toBeInViewport();
  await expect(page.locator('.cards li:visible')).toHaveCount(33);
  await expect(page.locator('.flows')).toBeVisible();
  await page.keyboard.press('Home');
  await page.waitForFunction(() => scrollY === 0);
  const theme = page.locator('#theme');
  await expect(theme).toHaveAccessibleName('Switch to dark mode');
  await theme.hover();
  await expect(page.locator('#tip')).toHaveText('Switch to dark mode');
  await page.keyboard.press('Escape');
  await expect(page.locator('#tip')).toBeHidden();
  await theme.click();
  await expect(theme).toHaveAccessibleName('Switch to light mode');
});

test('lab tests: circles, grading curve on a log scale, and drains', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/calculators/shear-strength');
  await page.locator('[data-path="test"]').selectOption('triaxial');
  await page.click('#example'); await page.click('#calculate');
  await expect(page.locator('#primary .big')).toBeVisible();
  await expect(page.locator('[data-path="test"]')).toHaveValue('triaxial'); // the example keeps the chosen test
  await expect(page.locator('.legend')).toContainText('Mohr circles');
  await page.goto('/calculators/soil-classification');
  await page.click('#example'); await page.click('#calculate');
  await expect(page.locator('#primary .big')).toHaveText('SP');
  await expect(page.locator('.chart svg text').filter({ hasText: /^0\.01$/ })).toHaveCount(1);
  await page.goto('/calculators/vertical-drains');
  await page.click('#example'); await page.click('#calculate');
  await expect(page.locator('#primary .big')).toContainText('81.12874');
});

test('the interface changes language and back, and answers stay the same', async ({ page }) => {
  await page.goto('/calculators/bearing-capacity');
  let answer;
  for (const [code, title, results, lang] of [['hi', 'धारण क्षमता', 'परिणाम', 'hi'], ['zh', '承载力', '结果', 'zh'], ['fr', 'Capacité portante', 'Résultats', 'fr']]) {
    await page.selectOption('#language', code);
    await expect(page.locator('h1')).toHaveText(title);
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${lang}`));
    if (!answer) { await page.click('#example'); await page.click('#calculate'); }
    await expect(page.locator('#results-title')).toHaveText(results);
    answer ??= await page.locator('.big').textContent();
    await expect(page.locator('.big')).toHaveText(answer);
  }
  await page.selectOption('#language', 'en');
  await expect(page.locator('h1')).toHaveText('Bearing capacity');
  await expect(page.locator('.big')).toHaveText(answer);
});

test('sentences with symbols in them are translated too', async ({ page }) => {
  await page.goto('/calculators/pile-capacity');
  await page.evaluate(() => localStorage.setItem('lang', 'fr'));
  await page.reload();
  await page.locator('#about-open').click();
  const said = page.locator('dialog[open] .bullets').first();
  await expect(said).toContainText('valeur des semelles superficielles');
  await expect(said).not.toContainText('shallow-footing');
  await expect(said.locator('sub').first()).toBeVisible();
});

test('a pop-up greys the whole width, with the space for the scrollbar', async ({ page }) => {
  await page.goto('/calculators/point-load');
  const ground = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const light = await ground();
  await page.locator('#about-open').click();
  await expect.poll(ground).not.toBe(light);
  await page.keyboard.press('Escape');
  await expect.poll(ground).toBe(light);
});
