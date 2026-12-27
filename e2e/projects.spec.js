'use strict';
const { test, expect } = require('@playwright/test');
const { spawn } = require('node:child_process');

async function newProject(page) {
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Riverside');
  await page.getByLabel('Project name').press('Tab');
  await page.goto('/project#ground');
  await page.getByLabel('Depth to water table').fill('1');
  const layer = page.getByRole('group', { name: 'Layer 1' });
  for (const [k, v] of [['Name', 'Soft clay'], ['Thickness', '6'], ['Unit weight above water', '17'], ['Unit weight below water', '18'], ['Cohesion', '12'], ['Friction angle', '24'], ['Undrained strength', '30']]) await layer.getByLabel(new RegExp(`^${k}( \\(|$)`)).fill(v);
}

test('one soil profile fills a calculator, and saved work sits in its project', async ({ page }) => {
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Pier 2' : undefined));
  await newProject(page);
  await page.goto('/calculators/bearing-capacity');
  await page.click('#example');
  await page.click('#soil-open');
  await page.locator('#soil-form .main').click();
  await expect(page.locator('#from')).toHaveText('Soil filled in from Riverside, layer 1 (Soft clay).');
  await expect(page.locator('#f-c')).toHaveValue('12');
  await expect(page.locator('#f-phi')).toHaveValue('24');
  await expect(page.locator('#f-dw')).toHaveValue('1');
  await page.click('#calculate');
  await page.click('#save');
  await page.fill('#save-name', 'Pier 1');
  await page.selectOption('#save-project', { label: 'Riverside' });
  await page.locator('#save-form .main').click();
  await expect(page.locator('#opened')).toContainText('Pier 1');
  await page.goto('/project#calculations');
  const row = (name) => page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });
  await expect(row('Pier 1')).toContainText('Follows the project');
  await expect(row('Pier 1')).toContainText('kPa');
  await page.getByRole('button', { name: 'Duplicate Pier 1' }).click();
  await page.getByRole('button', { name: 'Rename Pier 1 copy' }).click();
  await expect(row('Pier 2')).toBeVisible();
  await page.goto('/projects');
  const card = page.locator('.project-card').filter({ hasText: 'Riverside' });
  await page.fill('#find', 'nothing here');
  await expect(card).toHaveCount(0);
  await page.fill('#find', 'pier 2');
  await expect(card).toHaveCount(1);
  await page.fill('#find', '');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#backup')]);
  await page.getByRole('button', { name: 'Delete Riverside' }).click();
  await expect(page.getByRole('region', { name: 'Not in a project' }).getByRole('link')).toHaveCount(2);
  await page.setInputFiles('#backup-file', await file.path());
  await expect(page.locator('#note')).toHaveText('Added 1 project, 2 calculations and 0 drawings.');
  await card.getByRole('link', { name: 'Riverside' }).click();
  await page.goto('/project#ground');
  await page.getByLabel('Units').selectOption('us');
  await expect(page.getByRole('group', { name: 'Layer 1' }).getByLabel('Thickness (ft)')).toHaveValue('19.685');
  // The same ground in other units is not a change.
  await page.goto('/project#calculations');
  await expect(row('Pier 1')).toContainText('Follows the project');
});

const sample = async (page) => {
  await page.goto('/');
  await page.click('#example');
  await expect(page.locator('.tiles')).toBeVisible();
};

test('a change to the ground marks calculations out of date, and updating works them out again', async ({ page }) => {
  await sample(page);
  const footing = () => page.evaluate(() => JSON.parse(localStorage.saved).find((s) => s.name === 'Pad footing F1'));
  const before = await footing();
  await page.locator('.context-links').getByRole('link', { name: 'Ground' }).click();
  await page.getByRole('group', { name: 'Layer 1' }).getByLabel('Friction angle (°)').fill('26');
  await expect(page.getByRole('button', { name: 'Update them all' })).toBeVisible();
  await page.locator('.context-links').getByRole('link', { name: 'Calculations' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Pad footing F1Bearing' })).toContainText('Out of date');
  await expect(page.getByRole('row').filter({ hasText: 'Clay under the offices' })).toContainText('Follows the project');
  await page.getByRole('button', { name: 'Update all out of date' }).click();
  await expect(page.locator('#note')).toContainText('worked out again');
  await expect(page.getByText('Out of date', { exact: true })).toHaveCount(0);
  const after = await footing();
  expect(Number(after.result.value)).toBeLessThan(Number(before.result.value));
  expect(after.url).toContain('phi=26');
  // Opened, changed and saved again, it stays the same calculation.
  await page.getByRole('link', { name: 'Pad footing F1', exact: true }).click();
  await expect(page.locator('#primary .big')).toContainText(String(Math.trunc(Number(after.result.value))));
  await page.fill('#f-B', '3');
  await page.locator('#save').click();
  await expect(page.locator('#save-name')).toHaveValue('Pad footing F1');
  await page.locator('#save-form .main').click();
  const last = await footing();
  expect(last.id).toBe(before.id);
  expect(last.url).toContain('B=3');
  expect(last.link.fields).toContain('phi');
});

test('a drawing lives in its project, takes its soils and shows its result there', async ({ page }) => {
  await sample(page);
  await page.goto('/project#drawings');
  await page.getByRole('link', { name: 'Access road embankment' }).click();
  await expect(page.locator('#kept-in')).toContainText('Riverside offices');
  await page.getByRole('button', { name: 'Soils', exact: true }).click();
  await page.getByRole('button', { name: 'Take soils from the project' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.drawings)[0].data.soils.find((s) => s.name === 'Soft silty clay').phi)).toBe(22);
  await page.click('#calculate');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.drawings)[0].result?.F ?? 0), { timeout: 20000 }).toBeGreaterThan(0.5);
  await page.goto('/project#drawings');
  await expect(page.locator('.project-card')).toContainText('Factor of safety');
  await expect(page.locator('.project-card .mini')).toBeVisible();
  await page.goto('/projects');
  await page.locator('.project-card h3 a').click();
  await expect(page.getByRole('link', { name: '1 Drawings' })).toBeVisible();
});

test('the report holds the ground, every calculation with its working, and the drawings', async ({ page }) => {
  await sample(page);
  await page.goto('/project#report');
  const paper = page.getByRole('article', { name: 'Report' });
  await expect(paper).toContainText('Example client');
  await expect(paper.getByRole('heading', { name: 'Pad footing F1', exact: false }).first()).toBeVisible();
  await expect(paper.getByRole('heading', { name: 'Working' })).toHaveCount(5);
  await expect(paper.locator('.alert')).toHaveCount(await paper.locator('.alert').filter({ hasNotText: /could not/ }).count());
  await expect(paper.locator('figure .mini')).toBeVisible();
  await page.getByLabel('Pile P1, instead of pads').uncheck();
  await page.getByLabel('Working and assumptions').uncheck();
  await expect(paper).not.toContainText('Pile P1');
  await expect(paper.getByRole('heading', { name: 'Working' })).toHaveCount(0);
});

test('Ctrl K finds calculators, projects and drawings from any page', async ({ page }) => {
  await sample(page);
  await page.goto('/methods');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('access road');
  await expect(page.locator('#search-list [aria-selected="true"]')).toContainText('Access road embankment');
  await page.keyboard.press('Enter');
  await expect(page.locator('#project')).toHaveValue('Access road embankment');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('rankine');
  await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toHaveText('Rankine earth pressure');
});

test('a project shared to look at cannot be changed', async ({ page }) => {
  await sample(page);
  await page.evaluate(() => { const p = JSON.parse(localStorage.projects); p[0].cloud = { id: 'x', role: 'viewer', version: 1 }; localStorage.projects = JSON.stringify(p); });
  await page.reload();
  await expect(page.locator('#viewer')).toBeVisible();
  await page.goto('/project#ground');
  await expect(page.getByRole('group', { name: 'Layer 1' }).getByLabel('Name')).toBeDisabled();
  await page.goto('/calculators/point-load');
  await page.click('#example'); await page.click('#calculate'); await page.click('#save');
  await expect(page.locator('#save-project option')).toHaveCount(1);
});

test('favourites and recent calculators appear on the home page', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#quick')).toBeHidden();
  await page.goto('/calculators/rankine-pressure');
  await page.click('#star');
  await page.goto('/calculators/point-load');
  await page.click('#example');
  await page.click('#calculate');
  await expect(page.locator('#output')).toBeVisible();
  await page.goto('/');
  await expect(page.locator('#quick-list a')).toHaveText([/Rankine/, /Point load/]);
});

test('a phone shows inputs and results in turn', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/calculators/strip-load');
  await expect(page.locator('#views')).toBeHidden();
  await page.click('#example');
  await page.click('#calculate');
  await expect(page.locator('#primary')).toBeInViewport();
  await expect(page.locator('#fields')).toBeHidden();
  await expect(page.locator('.chart svg').first()).toBeVisible();
  await page.locator('#views').getByRole('button', { name: 'Inputs' }).click();
  await expect(page.locator('#f-B')).toBeVisible();
  await expect(page.locator('#output')).toBeHidden();
});

test('charts enlarge and save, and a report carries its title block and logo', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => { window.printed = true; }; });
  await page.goto('/calculators/strip-load');
  await page.click('#example');
  await page.click('#calculate');
  const [image] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save Pressure bulb as an image' }).click()]);
  expect(image.suggestedFilename()).toBe('pressure-bulb.png');
  const small = await page.locator('.charts .plot svg').first().evaluate((n) => n.clientWidth);
  await page.getByRole('button', { name: 'Enlarge Pressure bulb' }).click();
  expect(await page.locator('#chart-box .plot svg').evaluate((n) => n.clientWidth)).toBeGreaterThan(small);
  // The title, Save and Close share one row at the top.
  const middles = await page.locator('#chart-box').evaluate((n) => [...n.querySelectorAll('h3, .icon-tool')].map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }));
  expect(middles).toHaveLength(3);
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(2);
  await page.locator('#chart-box').getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#chart-box')).toBeHidden();
  await page.click('#print');
  await page.fill('#report-project', 'Hill road');
  await page.fill('#report-number', 'C-014');
  await page.setInputFiles('#report-logo', 'public/apple-touch-icon.png');
  await expect(page.locator('#logo-image')).toBeVisible();
  await page.locator('#report-form .main').click();
  await expect.poll(() => page.evaluate(() => window.printed)).toBe(true);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#report-head')).toContainText('C-014');
  await expect(page.locator('#report-head img')).toBeVisible();
});

test.describe('without a connection', () => {
  test.use({ serviceWorkers: 'allow' });
  test('pages open and calculations still work', async ({ page }, info) => {
    const port = 2300 + info.parallelIndex, site = `http://localhost:${port}`;
    const server = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port) } });
    try {
      await expect.poll(() => fetch(`${site}/healthz`).then((r) => r.ok, () => false)).toBe(true);
      await page.goto(site);
      await page.evaluate(() => navigator.serviceWorker.ready);
    } finally { server.kill(); await new Promise((ok) => { server.once('exit', ok); }); }
    await page.goto(`${site}/calculators/point-load?Q=1000&x=1&y=0&z=2&nu=0.3`);
    await expect(page.locator('#primary .big')).toContainText('68.329');
    await expect(page.locator('#local')).toBeVisible();
    await page.goto(`${site}/section`);
    await expect(page.locator('#calculate')).toBeVisible();
  });
});
