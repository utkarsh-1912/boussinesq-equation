'use strict';
const { test, expect } = require('@playwright/test');
const { spawn } = require('node:child_process');

async function newProject(page) {
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Riverside');
  await page.getByLabel('Project name').press('Tab');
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
  await page.goto('/projects');
  const project = page.getByRole('region', { name: 'Riverside' });
  await expect(project.getByRole('link', { name: 'Pier 1' })).toBeVisible();
  await project.getByRole('button', { name: 'Duplicate Pier 1' }).click();
  await project.getByRole('button', { name: 'Rename Pier 1 copy' }).click();
  await expect(project.getByRole('link', { name: 'Pier 2' })).toBeVisible();
  await page.fill('#find', 'pier 2');
  await expect(project.getByRole('link')).toHaveCount(1);
  await page.fill('#find', '');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#backup')]);
  await project.getByRole('button', { name: 'Delete Riverside' }).click();
  await expect(page.getByRole('region', { name: 'Not in a project' }).getByRole('link')).toHaveCount(2);
  await page.setInputFiles('#backup-file', await file.path());
  await expect(page.locator('#note')).toHaveText('Added 1 project and 2 calculations.');
  await expect(project.getByRole('link')).toHaveCount(2);
  await project.locator('.fold > summary').click();
  await project.getByLabel('Units').selectOption('us');
  await expect(project.getByLabel('Thickness')).toHaveValue('19.685');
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
  await page.keyboard.press('Escape');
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
