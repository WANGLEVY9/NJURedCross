import process from 'node:process';
import { defineConfig, devices } from '@playwright/test';
import config from './playwright.config.mjs';

// The fixture stores login state, attendance and adopted activities in memory.
// Give the phone a fresh dataset even when both projects run in one command.
const desktop = config.webServer;
const port = Number(desktop.env.PORT);
const fallback = port === 3121 || port === 65535 ? 3124 : port + 1;
const mobilePort = Number(process.env.PLAYWRIGHT_MOBILE_PREVIEW_PORT || fallback);
if (!Number.isInteger(mobilePort) || mobilePort < 1 || mobilePort > 65535 || mobilePort === port) {
  throw new Error('Set PLAYWRIGHT_MOBILE_PREVIEW_PORT to a different, valid port');
}
const mobileURL = 'http://127.0.0.1:' + mobilePort;

/** Use the installed Microsoft Edge; no separate Chromium download is needed. */
export default defineConfig({
  ...config,
  webServer: [
    desktop,
    { ...desktop, url: mobileURL + '/api/auth/session', env: { ...desktop.env, PORT: String(mobilePort) } },
  ],
  projects: [
    { name: 'desktop-edge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
    { name: 'mobile-edge', use: { ...devices['Pixel 7'], channel: 'msedge', baseURL: mobileURL } },
  ],
});
