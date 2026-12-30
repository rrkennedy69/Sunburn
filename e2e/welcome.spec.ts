import { test, expect, _electron as electron } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { createTestProfile, launchEnv, removeTestProfile } from './helpers';

/**
 * The welcome screen belongs to the browser app, so `dist/` is served over HTTP
 * and opened in a plain window, without the desktop bridge. Google is faked.
 */
const DIST = path.join(__dirname, '..', 'dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
};
const FAKE_GOOGLE = `window.google = { accounts: { oauth2: { initTokenClient: (config) => ({
  requestAccessToken: () => setTimeout(() => config.callback({ access_token: 'token', expires_in: 3600 }), 10),
}) } } };`;

let app: ElectronApplication;
let page: Page;
let server: http.Server;
let profile: string;

test.beforeAll(async () => {
  server = http.createServer((request, response) => {
    const name = new URL(request.url ?? '/', 'http://localhost').pathname;
    const file = path.join(DIST, name === '/' ? 'index.html' : name);
    if (!fs.existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    response.end(fs.readFileSync(file));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  profile = createTestProfile();
  app = await electron.launch({ args: ['.', '--no-sandbox'], env: launchEnv(profile) });
  await app.firstWindow();
  const opened = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }) => {
    void new BrowserWindow({ width: 1280, height: 900 }).loadURL('about:blank');
  });
  page = await opened;
  await page.route('https://accounts.google.com/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_GOOGLE }),
  );
  await page.route('https://www.googleapis.com/**', (route) =>
    route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: route.request().url().includes('/about')
        ? { user: { emailAddress: 'me@example.com' } }
        : { files: [] },
    }),
  );
  await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
});

test.afterAll(async () => {
  await app?.close();
  server?.close();
  removeTestProfile(profile);
});

const lock = () => page.locator('[data-welcome]');

async function pin(code: string) {
  for (const digit of code) await page.getByRole('button', { name: digit, exact: true }).click();
}

test('sets up a picture and a passcode after signing in', async () => {
  await expect(page.getByRole('heading', { name: 'Welcome to SunBurn' })).toBeVisible();
  await lock().getByLabel('Google client ID').fill('test-id');
  await lock().getByRole('button', { name: 'Sign in with Google' }).click();
  await page.getByRole('button', { name: 'Fox' }).click();
  await page.getByLabel('Your name').fill('Sam');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Choose a passcode' })).toBeVisible();
  await pin('2468');
  await expect(page.getByText('Once more, to be sure.')).toBeVisible();
  await pin('2468');
  await expect(
    page.getByRole('heading', { name: 'Hello, Sam' }).or(page.getByRole('button', { name: 'Not Now' })),
  ).toBeVisible();
  const notNow = page.getByRole('button', { name: 'Not Now' });
  if (await notNow.isVisible()) await notNow.click();
  await expect(lock()).toBeHidden();
  // Drive was connected by the unlocking tap, so the home screen lists it.
  await expect(page.getByRole('button', { name: 'Sign in to Google Drive' })).toBeHidden();
});

test('a reload stays open; opening it anew asks for the passcode', async () => {
  await page.reload();
  await expect(page.locator('[data-home-screen]')).toBeVisible();
  await expect(lock()).toBeHidden();

  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome back, Sam' })).toBeVisible();
  // Nothing behind the glass can be reached.
  await expect(
    page.getByRole('button', { name: 'New project' }).click({ timeout: 500 }),
  ).rejects.toThrow();
  await page.keyboard.type('1111');
  await expect(page.getByText('That is not your passcode.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.type('2468');
  await expect(lock()).toBeHidden();
});

test('locks from Settings', async () => {
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('openburn:settings')));
  await page.getByRole('button', { name: 'Lock now' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back, Sam' })).toBeVisible();
  await page.reload();
  await expect(lock()).toBeVisible();
});
