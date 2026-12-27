'use strict';
const { test, expect } = require('@playwright/test');
const WORDS = 'gravel lantern orbit', unique = () => `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function join(page, name) {
  await page.goto('/account');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('User name').fill(name);
  await page.getByLabel('Password').fill(WORDS);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page.locator('.code')).toHaveText(/^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/);
  await page.getByLabel('I have saved the code').check();
  await page.getByRole('button', { name: 'Go to projects' }).click();
  await expect(page.locator('#account-link')).toHaveText('Account');
}

test('two people work on one shared project', async ({ browser }) => {
  const a = await (await browser.newContext()).newPage(), b = await (await browser.newContext()).newPage();
  await join(a, unique());
  await a.getByRole('button', { name: 'New project' }).click();
  await expect(a.getByLabel('Project name')).toBeFocused();
  await a.keyboard.type('River bridge');
  await a.keyboard.press('Tab');
  await a.getByRole('button', { name: 'Keep in my account River bridge' }).click();
  await expect(a.locator('.badge')).toHaveText('In your account');
  await a.getByRole('button', { name: 'People in River bridge' }).click();
  await a.getByRole('button', { name: 'Invite to change' }).click();
  const link = await a.getByLabel('Invitation link').inputValue();

  // Invited before having an account: the invitation waits.
  await b.goto(link);
  await expect(b.locator('#note')).toContainText('You were invited');
  expect(b.url()).not.toContain('join');
  await join(b, unique());
  await b.getByRole('link', { name: 'River bridge' }).click();
  await expect(b.getByLabel('Project name')).toHaveValue('River bridge');
  await b.goto('/project#ground');
  await b.getByLabel('Thickness (m)').fill('4.5');
  await expect(b.locator('.cloud-state')).toHaveText('Up to date');
  await expect.poll(async () => { await a.reload(); await a.locator('.cloud-state').waitFor(); return a.evaluate(() => JSON.parse(localStorage.projects)[0].layers[0].h); }, { timeout: 15000 }).toBe('4.5');

  // Changes made apart are both kept.
  await b.context().setOffline(true);
  await b.getByLabel('Thickness (m)').fill('6');
  await a.goto('/project#ground');
  await a.getByLabel('Thickness (m)').fill('5');
  await expect.poll(() => a.evaluate(() => JSON.parse(localStorage.projects)[0].cloud.version)).toBeGreaterThan(2);
  await b.waitForTimeout(1500);
  await b.context().setOffline(false);
  await b.reload();
  await expect(b.locator('#note')).toContainText('your copy');
  expect(await b.evaluate(() => JSON.parse(localStorage.projects).map((p) => [p.name, p.layers[0].h]))).toEqual(expect.arrayContaining([['River bridge', '5'], ['River bridge (your copy)', '6']]));

  // Signing out takes account projects off this browser.
  await b.goto('/account');
  await b.getByRole('button', { name: 'Sign out' }).click();
  await expect(b.locator('#account-note')).toContainText('Signed out');
  expect(await b.evaluate(() => JSON.parse(localStorage.projects).map((p) => p.name))).toEqual(['River bridge (your copy)']);
});
