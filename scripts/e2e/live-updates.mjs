/**
 * Both live subscriptions, in real browsers.
 *
 * check.mjs races two volunteers for one bundle, so §3.1 — "two volunteers
 * claim the same bundle" — is proven through the UI. The other half of the
 * problem statement's hard part, "a shelter's needs change mid-route", was
 * not: `onRequestAmended` is wired into RunView and nothing ever asserted it
 * fires. A subscription that silently fails looks exactly like a subscription
 * that works until the moment someone demos it.
 *
 * So: a volunteer claims a bundle and sits on the run screen. The shelter
 * amends the request from the server, out of band, with no interaction in the
 * browser at all. The Amendment Card must then appear WITHOUT a reload.
 *
 * Stage 1 covers onBundleChanged: a second volunteer watches the board while
 * the first claims, and the bundle must leave the watcher's board on its own.
 * Stage 2 covers onRequestAmended, above.
 *
 * Both mutations go through AppSync with real tokens, never by invoking the
 * Lambda — AppSync publishes subscription events only for mutations that pass
 * through it, so a direct invoke tests a path no user takes and reports a
 * broken subscription that is not broken.
 *
 *   node scripts/e2e/live-updates.mjs [--headed]
 */
import { chromium } from '@playwright/test';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SHOTS = resolve(ROOT, '.e2e-shots');
mkdirSync(SHOTS, { recursive: true });

const cfg = JSON.parse(readFileSync(resolve(ROOT, 'e2e.local.json'), 'utf8'));
const out = JSON.parse(readFileSync(resolve(ROOT, 'amplify_outputs.json'), 'utf8'));
const custom = out.custom ?? {};
const BASE = process.env.E2E_BASE ?? 'http://localhost:5173';
const HEADED = process.argv.includes('--headed');

const REGION = custom.region ?? out.auth?.aws_region;
const lambda = new LambdaClient({ region: REGION });
// Reads are AppSync JS resolvers, not Lambdas — there is no listRequests to
// invoke, so the probe reads the request straight off the table.
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
const problems = [];
const note = (s) => console.log(s);
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  ${label}${detail ? `  \x1b[2m${detail}\x1b[0m` : ''}`);
  if (!pass) problems.push(label);
};

async function call(fnKey, args) {
  const res = await lambda.send(new InvokeCommand({
    FunctionName: custom[fnKey],
    Payload: Buffer.from(JSON.stringify({ arguments: args })),
  }));
  return JSON.parse(Buffer.from(res.Payload).toString());
}
const dataOf = (e) => (typeof e.data === 'string' ? JSON.parse(e.data || 'null') : e.data);

async function signIn(page, email) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[name="email"]', { timeout: 20000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', cfg.password);
  await page.click('button[type="submit"]');
  await page.waitForSelector('input[name="email"]', { state: 'detached', timeout: 30000 });
}

const browser = await chromium.launch({ channel: 'chrome', headless: !HEADED });
try {
  note('\n[1/4] volunteer signs in and claims a bundle');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await signIn(page, 'e2e-volunteer@blanketrun.test');
  await page.waitForSelector('h3', { timeout: 20000 });

  // A second volunteer watches the board and touches nothing (§W5.4).
  const watchCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const watcher = await watchCtx.newPage();
  await signIn(watcher, 'e2e-volunteer2@blanketrun.test');
  await watcher.waitForSelector('h3', { timeout: 20000 });
  const watched = (await watcher.locator('h3').first().innerText()).trim();
  await watcher.waitForTimeout(3000);       // let the socket settle

  // Claim whatever the board offers, so this does not depend on one fixture id.
  const claimable = await page.getByRole('button', { name: /^Claim$/ }).count();
  ok('the board offers at least one claimable bundle', claimable > 0, `${claimable} Claim buttons`);
  if (!claimable) throw new Error('nothing claimable on the board — run `npm run reset && npm run seed`');
  const take = page.locator('li').filter({ hasText: watched }).first()
    .getByRole('button', { name: /^Claim$/ });
  await take.click();
  await page.waitForTimeout(4500);
  const boardAfter = (await page.innerText('body')).replace(/\s+/g, ' ');
  note(`    board after claim: ${boardAfter.slice(0, 260)}`);
  await page.screenshot({ path: resolve(SHOTS, 'amend-01-claimed.png') });

  // onBundleChanged: the watcher must lose the bundle without lifting a finger.
  let left = false;
  for (let i = 0; i < 15; i++) {
    if (!(await watcher.innerText('body')).includes(watched)) { left = true; break; }
    await watcher.waitForTimeout(1000);
  }
  ok(`the claimed bundle left a WATCHING volunteer's board on its own (onBundleChanged fired)`,
    left, left ? `${watched} gone` : `${watched} still listed after 15s`);
  await watcher.screenshot({ path: resolve(SHOTS, 'amend-01b-watcher.png') });

  note('\n[2/4] volunteer collects the bundle, then stays on the run, untouched');
  await page.getByRole('tab', { name: /my run/i }).click();
  await page.waitForTimeout(2500);
  const runText = await page.innerText('body');
  ok('the run screen shows a claimed run',
    /confirm|deliver|pickup|collect|on the way|claimed/i.test(runText),
    runText.replace(/\s+/g, ' ').slice(0, 90));

  /**
   * W7 — a claim is not a departure. The run arrives here CLAIMED and the only
   * thing offered is "I have collected it"; the delivery form must NOT be on
   * screen yet, because a volunteer cannot hand over goods still on the hub
   * floor. Tapping it goes through AppSync with the volunteer's real token,
   * which is the only path a user ever takes.
   */
  ok('a claimed run offers collection, not a delivery form',
    /collected it/i.test(runText) && !/confirm what you handed over/i.test(runText),
    runText.replace(/\s+/g, ' ').slice(0, 90));

  await page.getByRole('button', { name: /collected it/i }).click();
  await page.waitForTimeout(3000);
  const startedText = await page.innerText('body');
  ok('starting the run swaps collection for the delivery form (CLAIMED → IN_PROGRESS)',
    /confirm what you handed over/i.test(startedText) && /on the road/i.test(startedText),
    startedText.replace(/\s+/g, ' ').slice(0, 90));

  ok('no Amendment Card yet — nothing has changed', !/order changed/i.test(startedText));
  await page.screenshot({ path: resolve(SHOTS, 'amend-02-run-before.png') });

  // Which request is this run against? Read it from the app's own state.
  // The run is keyed by the Cognito sub, which is what the app claims with.
  const volunteerSub = await page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && /CognitoIdentityServiceProvider\..*\.LastAuthUser$/.test(k)) {
        return localStorage.getItem(k);
      }
    }
    return null;
  });
  ok('read the signed-in volunteer id the app claims with', !!volunteerSub, volunteerSub ?? '');
  if (!volunteerSub) throw new Error('could not read the volunteer sub');

  note('\n[3/4] the shelter amends from the server, with no browser interaction');
  // Find the request this run committed against, straight from the API.
  // Read the request straight off the volunteer's own run row. Several seeded
  // requests already carry committedQty, so "the one with cargo on it" picks
  // the wrong one and the amendment lands on a request nobody is driving to.
  const runQ = await ddb.send(new QueryCommand({
    TableName: custom.blanketRunTableName,
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
    ExpressionAttributeValues: { ':pk': `VOL#${volunteerSub}`, ':sk': 'RUN#IN_PROGRESS#' },
  }));
  const run = (runQ.Items ?? [])[0];
  ok('the run exists in the table', !!run, run?.SK ?? '');
  if (!run) throw new Error('no run row for this volunteer');

  const reqQ = await ddb.send(new QueryCommand({
    TableName: custom.blanketRunTableName,
    KeyConditionExpression: 'PK = :pk AND SK = :sk',
    ExpressionAttributeValues: {
      ':pk': `SHELTER#${run.shelterId}`,
      ':sk': `REQ#${run.requestId}`,
    },
  }));
  const target = (reqQ.Items ?? [])[0];
  ok('found the request the run is committed against', !!target, target?.requestId ?? '');
  if (!target) throw new Error('no request to amend');

  /**
   * Through AppSync, with a real shelter token — NOT by invoking the Lambda.
   *
   * This is the whole reason the first version of this probe reported a broken
   * subscription: a direct InvokeCommand bypasses AppSync, and AppSync only
   * publishes a subscription event for a mutation that goes THROUGH it. The
   * product was fine; the test was measuring a path no user takes.
   */
  const shelterCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const shelterPage = await shelterCtx.newPage();
  await signIn(shelterPage, 'e2e-shelter@blanketrun.test');
  const amend = await shelterPage.evaluate(async ({ url, vars, query }) => {
    let token = null;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && /CognitoIdentityServiceProvider\..*\.idToken$/.test(k)) token = localStorage.getItem(k);
    }
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: token },
      body: JSON.stringify({ query, variables: vars }),
    });
    return r.json();
  }, {
    url: out.data.url,
    query: `mutation($shelterId:String!,$requestId:String!,$items:AWSJSON!,$expectedVersion:Int!,$actor:String){amendRequest(shelterId:$shelterId,requestId:$requestId,items:$items,expectedVersion:$expectedVersion,actor:$actor){ok data error { code message context }}}`,
    vars: {
      shelterId: target.shelterId,
      requestId: target.requestId,
      expectedVersion: target.version,
      items: JSON.stringify([...(target.items ?? []), { category: 'JACKET', size: 'CHILD', qty: 6 }]),
      actor: 'e2e-amendment-probe',
    },
  });
  const res = amend?.data?.amendRequest;
  ok('the amendment is accepted, through AppSync, by a signed-in shelter',
    res?.ok === true,
    res?.error ? `${res.error.code}: ${res.error.message}`
      : (amend?.errors?.[0]?.message ?? dataOf(res ?? {})?.summary ?? ''));

  note('\n[4/4] the card must arrive on its own');
  let arrived = false;
  for (let i = 0; i < 20; i++) {           // 20s, no reload, no click
    const t = await page.innerText('body');
    if (/order changed/i.test(t)) { arrived = true; break; }
    await page.waitForTimeout(1000);
  }
  await page.screenshot({ path: resolve(SHOTS, 'amend-03-run-after.png') });
  ok('the Amendment Card appeared WITHOUT a reload (onRequestAmended fired)', arrived,
    arrived ? '' : 'waited 20s on an untouched page');

  // Separate "the socket never fired" from "the data path is broken": force a
  // refetch by leaving the tab and coming back. If the card appears now, the
  // read path is sound and only the subscription is at fault.
  if (!arrived) {
    await page.getByRole('tab', { name: /board/i }).click();
    await page.waitForTimeout(800);
    await page.getByRole('tab', { name: /my run/i }).click();
    await page.waitForTimeout(3000);
    const forced = /order changed/i.test(await page.innerText('body'));
    note(`    after a forced refetch the card is ${forced ? 'PRESENT — so the read path works and the SOCKET is the fault' : 'STILL ABSENT — the read path itself is wrong'}`);
  }

  if (arrived) {
    const after = await page.innerText('body');
    ok('...and it says WHAT changed, not merely that something did',
      /jacket/i.test(after), (after.match(/.{0,60}changed.{0,80}/i) ?? [''])[0].replace(/\s+/g, ' ').trim());
    ok('...and offers both choices, because declining is a real option',
      /accept the new list/i.test(after) && /keep the original/i.test(after));
  }

  const real = consoleErrors.filter((e) => !/vite|hmr|favicon|react-refresh|download the react/i.test(e));
  ok('no console errors while the subscription delivered', real.length === 0, real.slice(0, 2).join(' | '));

  console.log(`\n${'─'.repeat(66)}`);
  if (problems.length === 0) console.log('\x1b[32m\x1b[1m  BOTH LIVE SUBSCRIPTIONS VERIFIED\x1b[0m\n');
  else { console.log(`\x1b[31m\x1b[1m  ${problems.length} PROBLEM(S)\x1b[0m`); for (const p of problems) console.log(`    - ${p}`); process.exitCode = 1; }
} finally {
  await browser.close();
}
