'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/section');
});
const type = async (page, ...lines) => { for (const l of lines) { await page.fill('#command', l); await page.press('#command', 'Enter'); } };

test('draws a section by typing, calculates, undoes and keeps it after a reload', async ({ page }) => {
  await expect(page.locator('#empty')).toBeVisible();
  await type(page, 'ground', '20,25', '@10,0', '@20,10', '@20,0', '');
  await expect(page.locator('.surface-line')).toHaveCount(1);
  await page.getByRole('button', { name: 'Stability', exact: true }).click();
  await page.locator('#panel').getByRole('button', { name: 'Check stability' }).click();
  await expect(page.locator('#panel .alert')).toContainText('Soil 1: enter');
  await page.getByRole('button', { name: 'Soils', exact: true }).click();
  for (const [name, v] of [['Unit weight above water', '20'], ['Unit weight below water', '20'], ['Cohesion', '3'], ['Friction angle', '19.6']]) await page.getByLabel(name).fill(v);
  await page.getByLabel('Friction angle').press('Tab');
  await page.getByRole('button', { name: 'Stability', exact: true }).click();
  await page.getByLabel('Level of a hard base').fill('20');
  await page.getByLabel('Level of a hard base').press('Tab');
  await page.click('#calculate');
  await expect(page.locator('#panel .big')).toHaveText(/^0\.98\d$/);
  await expect(page.locator('#panel .verdict')).toHaveText('Below 1.5');
  await expect(page.locator('.slip')).toHaveCount(2);
  // An edit removes the old answer, and the very next click still counts.
  await page.getByLabel('Required factor of safety').fill('0.9');
  await page.locator('#panel').getByRole('button', { name: 'Check stability' }).click();
  await expect(page.locator('#panel .verdict')).toHaveText('Meets 0.9');
  await page.reload();
  await expect(page.locator('.surface-line')).toHaveCount(1);
  await type(page, 'layer', '20,22', '70,22', '', 'undo');
  await expect(page.locator('.edge')).toHaveCount(0);
  await type(page, 'redo');
  await expect(page.locator('.edge')).toHaveCount(1);
});

test('draws with the mouse, moves a point and deletes a line', async ({ page }) => {
  await page.click('#draw-ground');
  const box = await page.locator('#canvas').boundingBox();
  const at = (x, y) => [box.x + box.width * x, box.y + box.height * y];
  for (const p of [[0.15, 0.6], [0.4, 0.6], [0.6, 0.35]]) await page.mouse.click(...at(...p));
  // Doubling back is refused.
  await page.mouse.click(...at(0.3, 0.3));
  await expect(page.locator('#say')).toContainText('double back');
  await page.mouse.dblclick(...at(0.9, 0.35));
  await expect(page.locator('.node')).toHaveCount(4);
  const y = page.getByLabel('Point 4 y, m'), before = await y.inputValue();
  const n = await page.locator('.node').nth(3).boundingBox();
  await page.mouse.move(n.x + 5, n.y + 5);
  await page.mouse.down();
  await page.mouse.move(n.x + 5, n.y - 60, { steps: 4 });
  await page.mouse.up();
  expect(Number(await y.inputValue())).toBeGreaterThan(Number(before));
  await page.click('#undo');
  await page.locator('#panel .link').first().click();
  await expect(y).toHaveValue(before);
  await page.getByRole('button', { name: 'Delete Ground surface' }).click();
  await expect(page.locator('#empty')).toBeVisible();
});

test('stages: add, cut, fill, check all, switch and undo', async ({ page }) => {
  await page.click('#example-2');
  const bar = page.locator('#stages button');
  await expect(bar).toHaveText(['Built', 'Flood', 'Trench at the toe', 'Add stage']);
  await page.getByRole('button', { name: 'Stability', exact: true }).click();
  await page.getByRole('button', { name: 'Check every stage' }).click();
  await expect(page.locator('#say')).toContainText('Worst stage: Trench at the toe', { timeout: 20000 }); // three full searches, slow on a shared machine
  await expect(page.locator('#stages .num')).toHaveCount(3);
  const first = await page.locator('#stages .num').first().textContent();
  await bar.nth(2).click();
  await expect(page.locator('.earlier')).toHaveCount(1);
  await bar.nth(3).click();
  await expect(bar).toHaveCount(5);
  await type(page, 'cut', '30,12', '40,12', '');
  await expect(page.locator('#say')).toHaveText('Ground cut.');
  await type(page, 'cut', '30,40', '40,40', '');
  await expect(page.locator('#say')).toContainText('Nothing was cut');
  await type(page, 'fill', '1,5', '4,7', '6,5', '');
  await page.getByRole('button', { name: 'Soils', exact: true }).click();
  await expect(page.getByLabel('Soil name').last()).toHaveValue('Fill');
  // Earlier stages keep their answers; the new one has none until its soil is complete.
  await expect(page.locator('#stages .num').first()).toHaveText(first);
  await expect(page.locator('#stages .num')).toHaveCount(3);
  await page.getByRole('button', { name: 'Stability', exact: true }).click();
  await expect(page.locator('#panel')).toContainText('Not ready');
  await type(page, 'undo', 'undo', 'undo');
  await expect(bar).toHaveCount(4);
  await page.reload();
  await expect(bar).toHaveCount(4);
  await page.getByRole('button', { name: 'Lines', exact: true }).click();
  await page.getByRole('button', { name: 'Delete stage' }).click();
  await expect(bar).toHaveCount(3);
});

test('places a wall and a footing, and opens their calculators filled in', async ({ page }) => {
  await type(page, 'ground', '0,5', '20,5', '21,9', '50,9', '');
  await page.getByRole('button', { name: 'Soils', exact: true }).click();
  await page.getByLabel('Typical values for Soil 1').selectOption({ label: 'Silty sand' });
  await type(page, 'wall', '19.5,0', '19.5,9');
  await expect(page.locator('#say')).toContainText('Wall added');
  await expect(page.locator('.solid')).toHaveCount(2);
  await page.getByRole('button', { name: 'Soils', exact: true }).click();
  await page.getByLabel('Typical values for Fill').selectOption({ label: 'Dense sand' });
  await type(page, 'footing', '28,8', '30,8');
  await expect(page.locator('.solid')).toHaveCount(3);
  await page.click('#calculate');
  await expect(page.locator('#panel .big')).toHaveText(/^\d\.\d{3}$/);
  await page.getByRole('button', { name: 'Walls', exact: true }).click();
  await page.getByRole('link', { name: 'Check bearing capacity' }).click();
  await expect(page.locator('#from')).toContainText('the section workspace');
  await expect(page.locator('[data-path="D"]')).toHaveValue('1');
  await page.goBack();
  await page.getByRole('button', { name: 'Walls', exact: true }).click();
  await page.getByRole('link', { name: 'Check sliding' }).click();
  await page.locator('[data-path="qa"]').fill('200');
  await page.click('#calculate');
  await expect(page.locator('#primary .big')).toBeVisible();
});

test('anchor and standing water', async ({ page }) => {
  await page.click('#example-2');
  await page.click('#calculate');
  const big = page.locator('#panel .big');
  await expect(big).toBeVisible();
  const before = Number(await big.textContent());
  await type(page, 'anchor', '20,0', '40,12.5');
  await expect(page.locator('.anchor')).toHaveCount(1);
  await page.getByLabel('Force, kN/m').fill('200');
  await page.click('#calculate');
  await expect(page.locator('#panel .result')).toContainText('Anchor 1');
  expect(Number(await big.textContent())).toBeGreaterThan(before);
  // An end above the ground is refused.
  await type(page, 'anchor', '14,0', '16,30');
  await expect(page.locator('#say')).toContainText('below the ground');
  await type(page, 'select', 'water', '0,9', '45,9', '');
  await expect(page.locator('.pond').first()).toBeAttached();
  await page.click('#calculate');
  await expect(big).toBeVisible();
});

test('example, DXF out and back, and bad files', async ({ page }) => {
  await page.click('#example-2');
  await page.click('#calculate');
  await expect(page.locator('#panel .big')).toHaveText(/^\d\.\d{3}$/);
  const save = async (id) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(id)]); return { name: d.suggestedFilename(), buffer: fs.readFileSync(await d.path()) }; };
  const dxf = await save('#save-dxf'), json = await save('#save-file');
  expect(dxf.name).toBe('Road embankment.dxf');
  await page.setInputFiles('#file', { ...dxf, mimeType: 'application/dxf' });
  await expect(page.locator('#say')).toContainText('2 layer lines, read as metres. The water table was imported too.');
  await page.setInputFiles('#file', { ...json, mimeType: 'application/json' });
  await expect(page.locator('#project')).toHaveValue('Road embankment');
  await page.setInputFiles('#file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('nope') });
  await expect(page.locator('#say')).toContainText('not a CiviLITE section file');
  await expect(page.locator('.surface-line')).toHaveCount(1);
});

for (const width of [320, 390, 860, 1100, 1920]) {
  test(`workspace has no sideways scrolling at ${width} px`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }); // layout only, so no waiting for fades
    await page.setViewportSize({ width, height: 850 });
    await page.click('#example-2');
    for (const tab of ['Boreholes', 'Lines', 'Soils', 'Loads', 'Walls', 'Stability', 'Settlement', 'Movement']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), tab).toBeLessThanOrEqual(width);
    }
  });
}

for (const [width, height] of [[1440, 900], [1366, 620], [1100, 560], [768, 1000], [390, 800], [320, 640]]) {
  test(`every tool and tab is in sight, or an arrow reaches it, at ${width} by ${height}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.click('#example');
    await expect(page.locator('.tiles')).toBeVisible();
    await page.goto('/project#drawings');
    await page.getByRole('link', { name: 'Access road embankment' }).click();
    await expect(page.locator('#canvas svg')).toBeVisible();
    // Full-size buttons in a single row or column: nothing squeezed, wrapped or stacked.
    const lines = (s, side) => page.locator(s).evaluateAll((all, k) => new Set(all.map((b) => Math.round(b.getBoundingClientRect()[k]))).size, side);
    expect(await lines('[data-tool]:not([data-tool="select"])', width > 1000 ? 'left' : 'top')).toBe(width > 1000 && height <= 800 ? 2 : 1);
    // The panel has one row for the model and one for the analysis.
    expect(await lines('[data-tab]', 'top')).toBe(2);
    if (width > 1000) for (const s of ['.tool-strip', '.tab-strip']) expect(await page.locator(`${s}[data-over]`).count(), s).toBe(0);
    expect(await page.locator('[data-tool]').evaluateAll((all) => all.every((b) => b.offsetWidth >= 60 && b.offsetHeight >= 47))).toBe(true);
    for (const [strip, item] of [['.tool-strip', '[data-tool="measure"]'], ['.tab-strip:has([data-tab="built"])', '[data-tab="built"]'], ['.tab-strip:has([data-tab="move"])', '[data-tab="move"]'], ['.act-strip', '#help-open']]) {
      const on = page.locator(`${strip} > .on`);
      if (await on.isVisible()) await expect(async () => { await on.evaluate((b) => b.click()); await expect(on).toBeDisabled({ timeout: 100 }); }).toPass({ timeout: 5000 });
      expect(await page.locator(item).evaluate((n, s) => { const r = n.getBoundingClientRect(), b = document.querySelector(s).children[1].getBoundingClientRect(); return r.left >= b.left - 2 && r.right <= b.right + 2 && r.top >= b.top - 2 && r.bottom <= b.bottom + 2; }, strip), item).toBe(true);
    }
    // The chosen tab stays in sight, and the side panel ends above the footer.
    await page.locator('[data-tab="lines"]').click();
    expect(await page.evaluate(() => document.querySelector('#panel').getBoundingClientRect().bottom <= document.querySelector('.foot').getBoundingClientRect().top)).toBe(true);
    expect(await page.locator('#canvas').evaluate((n) => n.clientHeight)).toBeGreaterThan(200);
  });
}

test('boreholes: import, build, edit, undo and add by hand', async ({ page }) => {
  await page.goto('/section');
  const { CSV_EXAMPLE } = await import('../public/js/section/holes.mjs');
  await page.setInputFiles('#file', { name: 'site.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV_EXAMPLE) });
  await expect(page.locator('#say')).toContainText('Imported 3 boreholes');
  await expect(page.locator('.log')).toHaveCount(8);
  await expect(page.locator('.edge')).toHaveCount(3);
  await expect(page.locator('.waterline').first()).toBeVisible();
  await page.getByLabel('BH2 layer 2 soil').fill('Firm clay');
  await page.getByLabel('BH2 layer 2 soil').press('Tab');
  await page.getByRole('button', { name: 'Build the layers again' }).click();
  await expect(page.locator('.edge')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.edge')).toHaveCount(3);
  await page.setInputFiles('#file', { name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2') });
  await expect(page.locator('#say')).toContainText('missing these columns');
  await expect(page.locator('.log')).toHaveCount(8);
  await page.reload();
  await expect(page.locator('.log')).toHaveCount(8);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('button', { name: 'Boreholes', exact: true }).click();
  await page.getByRole('button', { name: 'Add borehole' }).click();
  await page.getByRole('button', { name: 'Build the layers' }).click();
  await expect(page.locator('.surface-line')).toHaveCount(1);
});

test('water flow, tension crack and settlement', async ({ page }) => {
  await page.goto('/section');
  await page.getByRole('button', { name: 'Example', exact: true }).click();
  await page.getByLabel('Work out how water flows').check();
  await page.getByLabel('Depth of tension crack').fill('1');
  await page.getByLabel('Depth of tension crack').press('Tab');
  await expect(page.getByLabel('Share of crack filled')).toBeVisible();
  await page.click('#calculate');
  await expect(page.locator('#panel .big')).toHaveText(/^1\.\d{3}$/, { timeout: 20000 });
  await expect(page.locator('.flowline')).toHaveCount(1);
  await expect(page.locator('#panel')).toContainText('m³/day per m');
  await page.getByRole('button', { name: 'Settlement', exact: true }).click();
  await page.getByRole('button', { name: 'Calculate settlement' }).click();
  await expect(page.locator('#panel .big')).toHaveText(/^\d+(\.\d)? mm$/);
  await expect(page.locator('.sunk')).toHaveCount(1);
  const half = page.locator('#panel tr', { hasText: 'Half of it' });
  await expect(half).toHaveText(/\d+ (hours|days|months|years)$/);
  const slow = await half.innerText();
  await page.getByLabel('Water can also drain out below the base').check();
  await expect(half).not.toHaveText(slow);
  await page.getByRole('button', { name: 'Soils', exact: true }).click();
  await page.locator('#panel summary', { hasText: 'For settlement' }).nth(1).click();
  await page.getByLabel('Compression index', { exact: true }).fill('');
  await page.getByLabel('Compression index', { exact: true }).press('Tab');
  await page.getByRole('button', { name: 'Settlement', exact: true }).click();
  await expect(page.locator('#panel .alert')).toContainText('Soft silty clay: enter compression index');
});

test('finite elements: how a slope fails, and movement under a load', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/section');
  await page.getByRole('button', { name: 'Example', exact: true }).click();
  await page.getByRole('button', { name: 'Movement', exact: true }).click();
  await page.getByRole('button', { name: 'Work out the movement' }).click();
  await expect(page.locator('#panel .big')).toHaveText(/^\d+(\.\d)? mm$/, { timeout: 40000 });
  await expect(page.locator('.moved')).toHaveCount(1);
  await page.getByRole('button', { name: 'Trench at the toe' }).click();
  await expect(page.locator('#move-from')).toHaveValue('0');
  await page.getByRole('button', { name: 'Work out the movement' }).click();
  await expect(page.locator('.moved')).toHaveCount(1, { timeout: 40000 });
  await page.getByRole('button', { name: 'Built', exact: true }).click();
  await page.getByRole('button', { name: 'Find how it fails' }).click();
  await expect(page.locator('#panel .big')).toHaveText(/^1\.\d\d$/, { timeout: 40000 });
  expect(await page.locator('.strain').count()).toBeGreaterThan(5);
  // An answer never outlives the drawing it belongs to.
  await page.getByRole('button', { name: 'Loads', exact: true }).click();
  await page.locator('#panel').getByRole('button', { name: /Delete|Remove/ }).first().click();
  await page.getByRole('button', { name: 'Movement', exact: true }).click();
  await expect(page.locator('#panel .big')).toHaveCount(0);
  await page.getByRole('button', { name: 'Work out the movement' }).click();
  await expect(page.locator('#panel .alert')).toContainText('Add a load first');
});

test('movement: cracking and grip are kept with the drawing', async ({ page }) => {
  await page.goto('/section');
  await page.getByRole('button', { name: 'Example', exact: true }).click();
  await page.getByRole('button', { name: 'Movement', exact: true }).click();
  await expect(page.getByLabel('Grip between soil and concrete')).toHaveCount(0);
  await page.getByLabel('Let the soil crack where it is pulled').check();
  await page.reload();
  await page.getByRole('button', { name: 'Movement', exact: true }).click();
  await expect(page.getByLabel('Let the soil crack where it is pulled')).toBeChecked();
});

test('movement over time: at once, then as the water drains', async ({ page }) => {
  await page.goto('/section');
  await page.getByRole('button', { name: 'Example', exact: true }).click();
  await page.getByRole('button', { name: 'Movement', exact: true }).click();
  await page.getByRole('button', { name: 'Follow it over time' }).click();
  await expect(page.locator('#panel tr', { hasText: 'Straight away' }).first()).toContainText('mm', { timeout: 25000 });
  await expect(page.locator('#panel tr', { hasText: '90% of it' })).toHaveText(/(\d+ (hours|days|months|years)|Straight away)$/);
  await expect(page.locator('.moved')).toHaveCount(1);
});

test('the drawing fits again when the window changes, until the view is moved', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/section');
  await page.click('#example');
  const inside = () => page.evaluate(() => { const c = document.querySelector('#canvas').getBoundingClientRect(); return [...document.querySelectorAll('.surface-line, .soil-name, .mark')].every((n) => { const r = n.getBoundingClientRect(); return r.left >= c.left && r.right <= c.right && r.top >= c.top; }); });
  expect(await inside()).toBe(true);
  await page.setViewportSize({ width: 1050, height: 700 });
  await expect.poll(inside).toBe(true);
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.click('#zoom-in'); await page.waitForTimeout(300);
  const at = () => page.locator('.surface-line').getAttribute('d');
  const was = await at();
  await page.setViewportSize({ width: 1400, height: 900 }); await page.waitForTimeout(200);
  expect(await at()).toBe(was);
});

test('the prompt follows the tool and the drawing, and one yellow button says what it does', async ({ page }) => {
  await page.goto('/section');
  await expect(page.locator('#say')).toHaveText('Choose Ground to start drawing.');
  await page.click('#example');
  await page.reload();
  await expect(page.locator('#say')).toContainText('Click a line, load, anchor or wall');
  await page.click('[data-tool="measure"]');
  await expect(page.locator('#say')).toHaveText('Click two points to measure between them.');
  await page.click('[data-tool="select"]');
  await page.locator('[data-goto="loads"]').first().click({ force: true });
  await expect(page.locator('[data-tab="loads"]')).toHaveAttribute('aria-pressed', 'true');
  for (const tab of ['check', 'settle', 'move']) {
    await page.click(`[data-tab="${tab}"]`);
    await expect(page.locator('.studio .main:visible')).toHaveText(['Check stability']);
    await expect(page.locator('.limits li').first()).toBeVisible();
  }
  // Closed limits stay closed from tab to tab.
  await page.locator('.limits summary').click();
  await page.click('[data-tab="check"]');
  await expect(page.locator('.limits li').first()).toBeHidden();
});

for (const lang of ['fr', 'hi', 'zh']) {
  test(`the workspace leaves no English behind in ${lang}`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('lang', l), lang);
    await page.goto('/section');
    await page.click('#example');
    await page.click('#calculate');
    await expect(page.locator('#panel .result')).toBeVisible();
    const left = () => page.evaluate(async (l) => {
      const { translator } = await import('/js/translate.js'), say = translator(await import(`/js/lang/${l}.js`)), out = [];
      const walk = document.createTreeWalker(document.querySelector('.studio'), NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) {
        const t = n.data.trim(), next = say(t);
        if (/[A-Za-z]{4}/.test(t) && !n.parentElement.closest('svg, [data-own], script') && (next ? next !== t : l !== 'fr' && !/[^\x00-\x7f]{2}/.test(t))) out.push(t);
      }
      return out;
    }, lang);
    for (const tab of ['check', 'holes', 'lines', 'soils', 'loads', 'built', 'settle', 'move']) {
      await page.click(`[data-tab="${tab}"]`);
      expect(await left(), tab).toEqual([]);
      // Longer words still fit their buttons.
      expect(await page.locator('#panel button').evaluateAll((all) => all.filter((b) => b.scrollHeight > b.clientHeight + 1).map((b) => b.textContent)), tab).toEqual([]);
    }
    for (const tool of ['ground', 'wall', 'measure', 'select']) { await page.click(`[data-tool="${tool}"]`); expect(await left(), tool).toEqual([]); }
    // Names people typed stay as they are.
    await expect(page.locator('#stages button').first()).toContainText('Built');
  });
}
