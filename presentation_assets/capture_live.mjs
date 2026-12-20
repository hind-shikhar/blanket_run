/**
 * Read-only screenshot capture of the LIVE Blanket Run website
 * (https://main.d2c6lmokmarfkc.amplifyapp.com) for the presentation deck.
 * Does NOT click Claim / Take / Submit / Save — zero mutations!
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), 'live_shots');
mkdirSync(OUT, { recursive: true });

const BASE = process.env.SHOT_BASE ?? 'https://main.d2c6lmokmarfkc.amplifyapp.com';
const PASS = 'E2e-Blanket!462245';

const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };

async function waitQuiet(page, ms = 1800) {
  try {
    await page.waitForLoadState('networkidle', { timeout: 10000 });
  } catch {}
  await page.waitForTimeout(ms);
}

async function signIn(page, email) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('input[name="email"]', { timeout: 25000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await page.click('button[type="submit"]');
  await page.waitForSelector('input[name="email"]', { state: 'detached', timeout: 30000 });
  await waitQuiet(page, 2200);
}

async function save(page, name, fullPage = false) {
  const path = resolve(OUT, name);
  await page.screenshot({ path, fullPage });
  console.log('Saved', name);
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  // 1. Auth screen (desktop + phone)
  for (const [name, vp, full] of [
    ['auth-desktop.png', DESK, false],
    ['auth-phone.png', PHONE, true],
  ]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('input[name="email"]', { timeout: 25000 });
    await waitQuiet(page, 1500);
    await save(page, name, full);
    await ctx.close();
  }

  // 2. Hub console (all 4 tabs, read-only)
  {
    const ctx = await browser.newContext({ viewport: DESK, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await signIn(page, 'e2e-hub@blanketrun.test');
    await save(page, 'hub-intake.png', false);

    for (const [tab, fname] of [
      ['Stock', 'hub-stock-live.png'],
      ['Bundles', 'hub-bundles.png'],
      ['Activity', 'hub-activity.png'],
    ]) {
      const btn = page.getByRole('button', { name: tab, exact: true });
      if (await btn.count()) {
        await btn.first().click();
        await waitQuiet(page, 1400);
        await save(page, fname, false);
      }
    }
    await ctx.close();
  }

  // 3. Shelter console (read-only)
  {
    const ctx = await browser.newContext({ viewport: DESK, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await signIn(page, 'e2e-shelter@blanketrun.test');
    await save(page, 'shelter-desktop.png', false);
    await ctx.close();
  }

  // 4. Volunteer board (desktop + phone, read-only)
  {
    const ctx = await browser.newContext({ viewport: DESK, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await signIn(page, 'e2e-volunteer@blanketrun.test');
    await save(page, 'volunteer-board-desktop.png', false);
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await signIn(page, 'e2e-volunteer@blanketrun.test');
    await save(page, 'volunteer-board-phone.png', true);
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log('Done capturing live screenshots.');
