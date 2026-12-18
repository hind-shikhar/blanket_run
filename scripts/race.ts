/**
 * scripts/race.ts — OWNER: Shikhar (§9 item 5). The contention harness.
 *
 *   npm run race                  # local store, no AWS, instant
 *   npm run race -- --n=25        # more claimants than the plan's ten
 *   npm run race -- --mode=lambda # the deployed claim-bundle Lambda  ← the real proof
 *
 * §13 definition of done, item 5: if it touches bundle state, it survives this.
 *
 * It answers exactly one question — "two volunteers claim the same bundle" —
 * and it answers it the way the problem statement asks: N volunteers tap at the
 * same instant, EXACTLY ONE gets a run, and every loser gets a typed reason
 * plus alternatives rather than "something went wrong".
 *
 * Throttles are reported SEPARATELY from condition failures (§5 honest caveat).
 * 25 WCU will throttle a concurrent burst; a throttle is not a lost race, and a
 * harness that conflates the two gives an ambiguous result at 2am.
 */

import { randomUUID } from 'node:crypto';
import { MiniDdb } from './lib/mini-ddb.js';
import { makeClaimCore, type ClaimBundleResponse } from '../amplify/functions/claim-bundle/core.js';
import {
  contentionItems,
  CONTENTION_HUB,
  CONTENTION_SHELTER,
  CONTESTED_BUNDLE_ID,
  CONTESTED_REQUEST_ID,
  CONTESTED_QTY,
  RACERS,
} from '../packages/fixtures/src/contention.js';
import { key, type ClaimBundleInput } from '../packages/domain/src/index.js';

/** Tolerates both shapes: a plain value (a direct Lambda invoke returns one)
 *  and a JSON string (anything that has been through an AppSync AWSJSON field). */
function asValue(v: unknown): unknown {
  if (v == null) return null;
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v) as unknown; } catch { return v; }
}

const arg = (name: string, fallback: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;

const MODE = arg('mode', 'local');
const N = Number(arg('n', '10'));

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
};

let failures = 0;
const check = (label: string, passed: boolean, detail = '') => {
  console.log(`  ${passed ? c.green('PASS') : c.red('FAIL')}  ${label}${detail ? c.dim('  ' + detail) : ''}`);
  if (!passed) failures++;
};

// ─── Claimant factory ────────────────────────────────────────────────────────

const claimInput = (i: number, idempotencyKey = randomUUID()): ClaimBundleInput => ({
  bundleId: CONTESTED_BUNDLE_ID,
  hubId: CONTENTION_HUB.hubId,
  requestId: CONTESTED_REQUEST_ID,
  shelterId: CONTENTION_SHELTER.shelterId,
  volunteerId: RACERS[i % RACERS.length]!.volunteerId,
  volunteerName: RACERS[i % RACERS.length]!.name,
  qty: CONTESTED_QTY,
  expectedBundleVersion: 0,
  expectedRequestVersion: 0,
  idempotencyKey,
});

type Claimer = (input: ClaimBundleInput) => Promise<ClaimBundleResponse>;

async function localRunner(): Promise<{ claim: Claimer; store: MiniDdb }> {
  const store = new MiniDdb('BlanketRun');
  store.seed(contentionItems());
  const core = makeClaimCore({ ddb: store as never, table: 'BlanketRun' });
  return { claim: core.claimBundle, store };
}

async function lambdaRunner(): Promise<{ claim: Claimer; store: null }> {
  const { LambdaClient, InvokeCommand } = await import('@aws-sdk/client-lambda');
  const { readOutputs } = await import('./lib/table.js');
  const { claimBundleFunctionName: fn, region } = readOutputs();
  if (!fn) throw new Error('claimBundleFunctionName missing from amplify_outputs.json custom outputs.');

  const lambda = new LambdaClient({ region });
  console.log(c.dim(`  invoking ${fn} in ${region}`));

  return {
    store: null,
    claim: async (input) => {
      const res = await lambda.send(
        new InvokeCommand({
          FunctionName: fn,
          Payload: Buffer.from(JSON.stringify({ arguments: input })),
        }),
      );
      const body = JSON.parse(Buffer.from(res.Payload!).toString());
      if (body?.errorType) throw Object.assign(new Error(body.errorMessage), { name: body.errorType });
      return body as ClaimBundleResponse;
    },
  };
}

// ─── The race ────────────────────────────────────────────────────────────────

async function main() {
  console.log(c.bold(`\nBlanket Run — contention harness`));
  console.log(c.dim(`  mode=${MODE}  claimants=${N}  bundle=${CONTESTED_BUNDLE_ID}  qty=${CONTESTED_QTY}\n`));

  const { claim, store } = MODE === 'lambda' ? await lambdaRunner() : await localRunner();

  if (MODE === 'local') {
    console.log(
      c.yellow('  NOTE  ') +
        c.dim('local mode proves the conditions and the error mapping, not DynamoDB\n        isolation. Run --mode=lambda before the 19 Dec freeze.\n'),
    );
  }

  // ── 1. N volunteers tap at the same instant ──────────────────────────────
  const keys = Array.from({ length: N }, () => randomUUID());
  const settled = await Promise.allSettled(
    Array.from({ length: N }, (_, i) => claim(claimInput(i, keys[i]!))),
  );

  const responses: ClaimBundleResponse[] = [];
  let throttled = 0;
  let threw = 0;

  for (const s of settled) {
    if (s.status === 'fulfilled') {
      responses.push(s.value);
    } else {
      const name = (s.reason as { name?: string })?.name ?? '';
      if (/Throttl|ProvisionedThroughputExceeded/.test(name)) throttled++;
      else {
        threw++;
        console.log(c.red(`  threw: ${name} ${(s.reason as Error)?.message ?? ''}`));
      }
    }
  }

  const winners = responses.filter((r) => r.ok);
  const byCode = new Map<string, number>();
  for (const r of responses) {
    if (!r.ok && r.error) byCode.set(r.error.code, (byCode.get(r.error.code) ?? 0) + 1);
  }

  console.log(c.bold('\n  Result'));
  console.log(`    winners            ${winners.length}`);
  for (const [code, n] of [...byCode].sort()) console.log(`    ${code.padEnd(19)}${n}`);
  if (throttled) console.log(c.yellow(`    throttled          ${throttled}  (capacity, NOT a lost race)`));
  if (threw) console.log(c.red(`    unexpected throws  ${threw}`));

  console.log(c.bold('\n  Assertions'));
  check('exactly one volunteer wins the bundle', winners.length === 1, `got ${winners.length}`);
  check(
    'every loser gets a typed error code, never a bare failure',
    responses.filter((r) => !r.ok).every((r) => !!r.error?.code),
  );
  check(
    'losers are told ALREADY_CLAIMED, not a generic fault',
    (byCode.get('ALREADY_CLAIMED') ?? 0) === responses.length - winners.length,
    `${byCode.get('ALREADY_CLAIMED') ?? 0} of ${responses.length - winners.length}`,
  );
  check('no unexpected exceptions escaped the Lambda', threw === 0);

  // §2.7 — the loser's recovery state is part of the feature, so test it.
  const loser = responses.find((r) => !r.ok && r.error?.code === 'ALREADY_CLAIMED');
  // AWSJSON is a plain value in the Lambda's own return; only AppSync encodes it.
  const alts = (asValue(loser?.alternatives) as unknown[] | null) ?? [];
  check('the loser is handed alternatives, not a dead end', alts.length > 0, `${alts.length} offered`);

  const ctx = (asValue(loser?.error?.context) as Record<string, unknown> | null) ?? {};
  check('the loser is told WHO won', typeof ctx.claimedBy === 'string' && ctx.claimedBy.length > 0, String(ctx.claimedBy));

  // ── 2. Idempotent replay (§2.6) ──────────────────────────────────────────
  const winnerIndex = settled.findIndex((s) => s.status === 'fulfilled' && s.value.ok);
  if (winnerIndex >= 0) {
    const replay = await claim(claimInput(winnerIndex, keys[winnerIndex]!));
    check('replaying the winner\'s idempotencyKey returns the ORIGINAL result', replay.ok === true);
    check(
      'the replayed run is the same run, not a second one',
      replay.data?.runId === winners[0]?.data?.runId,
      `${replay.data?.runId} vs ${winners[0]?.data?.runId}`,
    );
    check('the replay is flagged as a replay', replay.data?.replayed === true);
  }

  // ── 3. The §5 stock invariant ────────────────────────────────────────────
  if (store) {
    const stock = store.get(
      key.hubStock(CONTENTION_HUB.hubId, 'BLANKET', 'ADULT').PK,
      key.hubStock(CONTENTION_HUB.hubId, 'BLANKET', 'ADULT').SK,
    );
    const total = (stock?.available ?? 0) + (stock?.allocated ?? 0) + (stock?.committed ?? 0);
    check(
      'stock invariant: available + allocated + committed is unchanged',
      total === 260,
      `available=${stock?.available} allocated=${stock?.allocated} committed=${stock?.committed} total=${total}`,
    );
    check(
      'exactly one claim moved stock from allocated to committed',
      stock?.committed === CONTESTED_QTY,
      `committed=${stock?.committed}`,
    );

    const req = store.get(
      key.request(CONTENTION_SHELTER.shelterId, CONTESTED_REQUEST_ID).PK,
      key.request(CONTENTION_SHELTER.shelterId, CONTESTED_REQUEST_ID).SK,
    );
    check(
      'the shelter was committed exactly once, never over-committed',
      req?.committedQty === CONTESTED_QTY,
      `committedQty=${req?.committedQty} of requestedQty=${req?.requestedQty}`,
    );

    const ledger = store.all().filter((i) => String(i.PK).startsWith('LEDGER#'));
    check('exactly one BUNDLE_CLAIMED ledger event was written', ledger.length === 1, `${ledger.length} events`);

    const runs = store.all().filter((i) => String(i.SK).startsWith('RUN#'));
    check('exactly one run exists', runs.length === 1, `${runs.length} runs`);

    console.log(
      c.dim(
        `\n  store ops: ${store.stats.transactions} transactions (${store.stats.cancelled} cancelled), ` +
          `${store.stats.gets} gets, ${store.stats.queries} queries`,
      ),
    );
  } else {
    console.log(c.dim('\n  stock invariant: check it against the table (§5) — run scripts/reset.ts first.'));
  }

  console.log(
    failures === 0
      ? c.green(c.bold('\n  ALL ASSERTIONS PASSED\n'))
      : c.red(c.bold(`\n  ${failures} ASSERTION(S) FAILED\n`)),
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(c.red(`\n  harness error: ${(err as Error).message}\n`));
  process.exit(1);
});
