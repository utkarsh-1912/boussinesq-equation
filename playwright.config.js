'use strict';
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: 'http://localhost:2100',
    // Set CHROMIUM to use a browser that is already installed.
    launchOptions: { executablePath: process.env.CHROMIUM || undefined },
  },
  webServer: { command: 'node server.js', url: 'http://localhost:2100/healthz', env: { PORT: '2100', RATE_LIMIT: '100000' } },
});
