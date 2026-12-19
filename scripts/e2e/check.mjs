/**
 * Visual + behavioural check of every screen, driving the real Chrome.
 *
 * Owner: Shikhar (platform). This is the check nobody could run until now:
 * typecheck and build prove the code compiles, they do not prove a screen
 * renders. Signs in as each role, screenshots phone + desktop, collects
 * console errors, then races two volunteers for one bundle in two separate
 * browser contexts -- the §3.1 requirement, through the UI rather than the SDK.
 *
 *   node scripts/e2e/check.mjs [--headed]
 */
import { chromium } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SHOTS = resolve(ROOT, '.e2e-shots');
mkdirSync(SHOTS, { recursive: true });

const cfg = JSON.parse(readFileSync(resolve(ROOT, 'e2e.local.json'), 'utf8'));
const by = (email) => cfg.users.find((u) => u.email === email);
const BASE = process.env.E2E_BASE ?? 'http://localhost:5173';
const HEADED = process.argv.includes('--headed');

const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };

const problems = [];
const shots = [];
const note = (s) => console.log(s);

/** Console errors that are real, not Vite/React dev noise. */
function watch(page, where) {
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    const t = m.text();
    if (/Download the React DevTools|\[vite\] connect|React Router Future Flag/.test(t)) return;
    problems.push({ where, kind: m.type(), text: t.slice(0, 300) });
  });
  page.on('pageerror', (e) => problems.push({ where, kind: 'pageerror', text: String(e).slice(0, 300) }));
  page.on('requestfailed', (r) => {
    const u = r.url();
    if (u.startsWith('data:') || /\/@vite\/client/.test(u)) return;
    problems.push({ where, kind: 'requestfailed', text: `${r.failure()?.errorText} ${u.slice(0, 160)}` });
  });
}

async function shot(page, name) {
  const file = resolve(SHOTS, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  const { width, height } = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
  }));
  shots.push({ name, file, width, height });
  note(`    shot  ${name.padEnd(28)} ${width}x${height}`);
  return { width, height };
}

/** Horizontal overflow at phone width is the classic responsive break. */
async function checkNoHOverflow(page, where) {
  const over = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > vw + 1) {
        bad.push(`${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''} right=${Math.round(r.right)} vw=${vw}`);
        if (bad.length >= 4) break;
      }
    }
    return bad;
  });
  for (const o of over) problems.push({ where, kind: 'overflow-x', text: o });
  return over.length;
}

async function signIn(page, email) {
  const u = by(email);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[name="email"]', { timeout: 20000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', cfg.password);
  await page.click('button[type="submit"]');
  await page.waitForSelector('input[name="email"]', { state: 'detached', timeout: 30000 });
  return u;
}

const browser = await chromium.launch({ channel: 'chrome', headless: !HEADED });

try {
  // ── 1. auth screen, signed out, both widths ───────────────────────────────
  note('\n[1/6] auth screen');
  for (const [tag, vp] of [['phone', PHONE], ['desktop', DESK]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    watch(page, `auth-${tag}`);
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('input[name="email"]');
    await shot(page, `01-auth-signin-${tag}`);
    if (tag === 'phone') await checkNoHOverflow(page, 'auth-phone');

    // Stitch fidelity, measured in the browser rather than in the source.
    if (tag === 'phone') {
      const style = await page.evaluate(() => {
        const btn = document.querySelector('button[type="submit"]');
        const cs = btn && getComputedStyle(btn);
        const h1 = document.querySelector('h1');
        const shell = document.querySelector('.min-h-screen');
        return {
          font: h1 ? getComputedStyle(h1).fontFamily : '(no h1)',
          fontLoaded: document.fonts.check('700 24px "Plus Jakarta Sans"'),
          bg: shell ? getComputedStyle(shell).backgroundColor : '(no shell)',
          btnBg: cs?.backgroundColor,
          btnRadius: cs?.borderRadius,
          symbols: !!document.querySelector('link[href*="Material+Symbols"]'),
          hero: !!document.querySelector('img[alt*="volunteer"]'),
        };
      });
      note(`    stitch  font=${style.font.split(',')[0]} loaded=${style.fontLoaded} bg=${style.bg} btn=${style.btnBg} r=${style.btnRadius} symbols=${style.symbols} hero=${style.hero}`);
      if (!/Jakarta/i.test(style.font)) problems.push({ where: 'auth', kind: 'stitch', text: `body font is ${style.font}` });
      if (style.btnRadius !== '9999px') problems.push({ where: 'auth', kind: 'stitch', text: `submit radius ${style.btnRadius}, Stitch says pill` });
    }

    // Sign-up view: the role selector + the role-correct location picker.
    await page.getByRole('tab', { name: /sign up/i }).click().catch(() => {});
    await page.waitForTimeout(250);
    await shot(page, `02-auth-signup-${tag}`);
    await ctx.close();
  }

  // ── 2..5. one console per role ────────────────────────────────────────────
  const tours = [
    {
      n: '[2/7] volunteer board', email: 'e2e-volunteer@blanketrun.test', slug: '03-volunteer-board',
      after: async (page) => {
        await page.waitForSelector('h3', { timeout: 20000 });
        const n = await page.locator('li').count();
        note(`    board   ${n} list items`);
        const claims = await page.getByRole('button', { name: /^Claim$/ }).count();
        // W2b: a bundle too big for the shelter's remaining need now offers
        // "Take N" (split then claim) instead of a dead Claim button. Both are
        // a usable board; zero of BOTH is the real failure.
        const takes = await page.getByRole('button', { name: /^Take \d+$/ }).count();
        note(`    claim   ${claims} claim, ${takes} split-and-take buttons`);
        if (claims + takes === 0) {
          problems.push({ where: 'board', kind: 'empty', text: 'no Claim or Take buttons on the board' });
        }
      },
    },
    {
      n: '[3/7] volunteer run', email: 'e2e-volunteer@blanketrun.test', slug: '04-volunteer-run',
      after: async (page) => { await page.getByRole('tab', { name: /my run/i }).click(); await page.waitForTimeout(600); },
    },
    {
      n: '[4/7] hub console', email: 'e2e-hub@blanketrun.test', slug: '05-hub',
      after: async (page, tag) => {
        for (const t of ['Intake', 'Stock', 'Bundles', 'Activity']) {
          await page.getByRole('tab', { name: t }).click();
          await page.waitForTimeout(500);
          await shot(page, `05-hub-${t.toLowerCase()}-${tag}`);
          if (tag === 'phone') await checkNoHOverflow(page, `hub-${t}-phone`);
        }
      },
      skipMainShot: true,
    },
    {
      n: '[5/7] shelter console', email: 'e2e-shelter@blanketrun.test', slug: '06-shelter',
      after: async (page) => { await page.waitForTimeout(900); },
    },
  ];

  for (const tour of tours) {
    note(`\n${tour.n}`);
    for (const [tag, vp] of [['phone', PHONE], ['desktop', DESK]]) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      watch(page, `${tour.slug}-${tag}`);
      await signIn(page, tour.email);
      await page.waitForTimeout(1200);
      await tour.after?.(page, tag);
      if (!tour.skipMainShot) await shot(page, `${tour.slug}-${tag}`);
      if (tag === 'phone') await checkNoHOverflow(page, `${tour.slug}-phone`);
      await ctx.close();
    }
  }

  // ── 6. splitBundle, through the UI (W2b) ──────────────────────────────────
  //
  // The Lambda is covered by golden-path and edge-cases. What only a browser
  // can prove is that the board OFFERS the split when a bundle is too big for
  // the need, and that one tap really does carve it, claim the right part and
  // leave the remainder behind for somebody else.
  note('\n[6/7] a bundle too big for the need is split, then claimed');
  {
    const ctx = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    watch(page, 'split');
    await signIn(page, 'e2e-volunteer@blanketrun.test');
    await page.waitForSelector('h3', { timeout: 20000 });
    await page.waitForTimeout(1500);

    const takeBtn = page.getByRole('button', { name: /^Take \d+$/ }).first();
    const offered = await page.getByRole('button', { name: /^Take \d+$/ }).count();
    if (offered === 0) {
      problems.push({
        where: 'split', kind: 'missing',
        text: 'no "Take N" offered — the seeded over-sized bundle (B-6XJ) is gone or already claimed',
      });
    } else {
      const card = page.locator('li')
        .filter({ has: page.getByRole('button', { name: /^Take \d+$/ }) }).first();
      const before = (await card.innerText()).replace(/\s+/g, ' ');
      const label = (await takeBtn.innerText()).trim();
      const want = Number(label.replace(/\D/g, ''));
      note(`    offer   ${label}  on  ${before.slice(0, 70)}`);
      await shot(page, '08-split-offer');

      const boardCountBefore = await page.locator('li').count();
      await takeBtn.click();
      await page.waitForTimeout(8000);

      const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      const won = /Claimed . it is yours/.test(body);
      note(`    claimed after split: ${won}`);
      if (!won) {
        problems.push({ where: 'split', kind: 'claim', text: `split did not lead to a claim: ${body.slice(0, 200)}` });
      }

      await page.getByRole('tab', { name: /my run/i }).click();
      await page.waitForTimeout(2500);
      const run = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      // The run must carry the SPLIT quantity, not the original bundle's.
      if (!run.includes(`${want} \u00d7`)) {
        problems.push({ where: 'split', kind: 'qty', text: `run sheet does not show ${want} units: ${run.slice(0, 200)}` });
      } else {
        note(`    run sheet carries ${want} units, not the original bundle size`);
      }
      await shot(page, '09-split-run');

      await page.getByRole('tab', { name: /^board$/i }).click();
      await page.waitForTimeout(2500);
      const after = await page.locator('li').count();
      // One bundle was claimed, one remainder appeared: the count holds.
      note(`    board    ${boardCountBefore} -> ${after} cards (remainder stayed behind)`);
      if (after < boardCountBefore) {
        problems.push({ where: 'split', kind: 'remainder', text: `the remainder did not return to the board (${boardCountBefore} -> ${after})` });
      }
    }
    await ctx.close();
  }

  // ── 7. the race, through the UI, two real browser contexts ────────────────
  note('\n[7/7] two volunteers, one bundle, through the UI');
  const ctxA = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2 });
  const ctxB = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2 });
  const [a, b] = [await ctxA.newPage(), await ctxB.newPage()];
  watch(a, 'race-A'); watch(b, 'race-B');
  await signIn(a, 'e2e-volunteer@blanketrun.test');
  await signIn(b, 'e2e-volunteer2@blanketrun.test');
  await a.waitForSelector('h3'); await b.waitForSelector('h3');

  // Pick a card that actually offers a whole-bundle Claim. Since W2b the first
  // card on the board may offer "Take N" instead, and racing two volunteers on
  // a split would be testing a different thing: each would carve off their own
  // new bundle and BOTH would win, which is correct behaviour and not the
  // contention this check exists to prove.
  const cardA = a.locator('li').filter({ has: a.getByRole('button', { name: /^Claim$/ }) }).first();
  await cardA.waitFor({ timeout: 20000 });
  const target = (await cardA.locator('h3').first().innerText()).trim();
  note(`    target  ${target}`);
  const cardB = b.locator('li').filter({ hasText: target }).first();
  const btnA = cardA.getByRole('button', { name: /^Claim$/ });
  const btnB = cardB.getByRole('button', { name: /^Claim$/ });
  await btnA.waitFor(); await btnB.waitFor();

  await Promise.all([btnA.click(), btnB.click()]);
  await a.waitForTimeout(4500); await b.waitForTimeout(4500);

  const textOf = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const [ta, tb] = [await textOf(a), await textOf(b)];
  const wonA = /Claimed — it is yours/.test(ta);
  const wonB = /Claimed — it is yours/.test(tb);
  const lostA = /Someone just took|was simply gone|Nothing was taken from you/.test(ta);
  const lostB = /Someone just took|was simply gone|Nothing was taken from you/.test(tb);

  await shot(a, '07-race-A');
  await shot(b, '07-race-B');

  note(`    A: won=${wonA} lost=${lostA}`);
  note(`    B: won=${wonB} lost=${lostB}`);
  const winners = Number(wonA) + Number(wonB);
  const losers = Number(lostA) + Number(lostB);
  if (winners !== 1) problems.push({ where: 'race', kind: 'contention', text: `${winners} winners, expected exactly 1` });
  if (losers !== 1) problems.push({ where: 'race', kind: 'contention', text: `${losers} losers shown the recovery card, expected 1` });

  // The winner is named by whatever the session calls them; these accounts have
  // no display name, so that is their email. Assert the OTHER volunteer's
  // identity appears on the loser's card, which is the §3.1 requirement.
  const loser = lostA ? ta : lostB ? tb : '';
  const winnerId = lostA ? 'e2e-volunteer2@blanketrun.test' : 'e2e-volunteer@blanketrun.test';
  const liveA = /● live/.test(ta), liveB = /● live/.test(tb);
  note(`    live badge: A=${liveA} B=${liveB}`);
  if (!liveA || !liveB) problems.push({ where: 'race', kind: 'subscription', text: 'board still shows "polling": the socket never came up' });
  // §W5.4: the bundle just claimed must leave the loser's board.
  const loserBoard = lostA ? ta : tb;
  if (losers === 1 && loserBoard.includes(`${target} Available`)) {
    problems.push({ where: 'race', kind: 'subscription', text: `${target} is still listed as Available on the loser's board` });
  }
  const namesWinner = loser.includes(winnerId) && /claimed this first/i.test(loser);
  note(`    loser is told who won: ${namesWinner}`);
  const altCount = (loser.match(/Take this/g) ?? []).length;
  note(`    alternatives offered to the loser: ${altCount}`);
  if (losers === 1 && altCount === 0) problems.push({ where: 'race', kind: 'contention', text: 'loser was offered no alternatives' });
  if (losers === 1 && !namesWinner) problems.push({ where: 'race', kind: 'contention', text: 'loser card does not name the winner' });

  await ctxA.close(); await ctxB.close();
} finally {
  await browser.close();
}

// ── report ──────────────────────────────────────────────────────────────────
note(`\n${'─'.repeat(66)}`);
note(`${shots.length} screenshots -> ${SHOTS}`);
if (problems.length === 0) {
  note('NO PROBLEMS FOUND');
} else {
  note(`${problems.length} PROBLEM(S):`);
  const seen = new Set();
  for (const p of problems) {
    const k = `${p.kind}|${p.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    note(`  [${p.kind}] ${p.where}: ${p.text}`);
  }
  process.exitCode = 1;
}
