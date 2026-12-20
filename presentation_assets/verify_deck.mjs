import fs from 'node:fs';
import { chromium } from '@playwright/test';

const html = fs.readFileSync('Blanket_Run_Interactive_Deck.html', 'utf8');
const refs = [...html.matchAll(/(?:src:\s*'|src=")([^'"]+\.png)/g)].map((m) => m[1]);
const uniq = [...new Set(refs)];
const missing = uniq.filter((p) => !fs.existsSync(p));
console.log('Image refs:', uniq.length, 'Missing:', missing);

const b = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1.25 });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file:///C:/Users/Hp/Desktop/blanket_run/Blanket_Run_Interactive_Deck.html', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(500);
  await p.click('nav button:has-text("NCR Map")');
  await p.waitForTimeout(300);
  await p.screenshot({ path: 'presentation_assets/verify_deck_map.png' });
  await p.click('nav button:has-text("Race Lab")');
  await p.click('button:has-text("Fire 10 Simultaneous Claims")');
  await p.waitForTimeout(1600);
  await p.screenshot({ path: 'presentation_assets/verify_deck_race.png' });
  await p.click('nav button:has-text("Invariant")');
  await p.click('button:has-text("+40 Good Intake")');
  await p.click('button:has-text("Bundle 20")');
  await p.waitForTimeout(250);
  await p.screenshot({ path: 'presentation_assets/verify_deck_inv.png' });
  await p.click('nav button:has-text("Screens")');
  await p.waitForTimeout(300);
  await p.screenshot({ path: 'presentation_assets/verify_deck_shots.png' });
  console.log('Console/Page errors:', errs.length, errs);
} finally {
  await b.close();
}
