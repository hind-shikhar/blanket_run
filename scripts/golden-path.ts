/**
 * scripts/golden-path.ts — the 18 Dec 20:00 checkpoint, executable.
 *
 * §10: "GOLDEN PATH — thin chain on real data, all four present:
 *       intake → bundle → request → claim → run visible".
 *
 * §0 says that checkpoint is never moved. This script is what it means to pass
 * it: every step runs against the deployed Lambdas and the real table, and the
 * §5 stock invariant is asserted at the end rather than eyeballed.
 *
 *   npm run golden
 */

import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { key, gsi1 } from '@blanket-run/domain';
import { readOutputs } from './lib/table.js';

const c = {
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
};

const out = readOutputs();
const region = out.region as string;
const TABLE = out.blanketRunTableName as string;
const lambda = new LambdaClient({ region });
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));

const checks: Array<{ label: string; pass: boolean; detail: string }> = [];
const check = (label: string, pass: boolean, detail = '') => {
  checks.push({ label, pass, detail });
  console.log(`  ${pass ? c.green('PASS') : c.red('FAIL')}  ${label}${detail ? c.dim('  ' + detail) : ''}`);
};

interface Envelope {
  ok: boolean;
  data: string | Record<string, unknown> | null;
  error: { code: string; message: string; context: string | null } | null;
}

async function call(fnKey: string, args: Record<string, unknown>): Promise<Envelope> {
  const fn = out[fnKey] as string | undefined;
  if (!fn) throw new Error(`${fnKey} missing from amplify_outputs.json — redeploy the sandbox.`);
  const res = await lambda.send(
    new InvokeCommand({ FunctionName: fn, Payload: Buffer.from(JSON.stringify({ arguments: args })) }),
  );
  const body = JSON.parse(Buffer.from(res.Payload!).toString());
  if (body?.errorType) throw Object.assign(new Error(body.errorMessage), { name: body.errorType });
  return body as Envelope;
}

// claimBundle returns `data` as a typed ClaimBundleData object (its schema
// declares a ref, not AWSJSON); the other five stringify theirs. Accept both
// rather than make five owners change their envelope to suit one harness.
const dataOf = <T>(e: Envelope): T =>
  (typeof e.data === 'string' ? (JSON.parse(e.data ?? 'null') as T) : (e.data as unknown as T));

const HUB = 'H-DWARKA-12';
const SHELTER = 'S-NIZAMUDDIN';
const VOL = 'V-GOLDEN';
const QTY = 35;

async function stockRow() {
  const r = await ddb.send(
    new GetCommand({ TableName: TABLE, Key: key.hubStock(HUB, 'JACKET', 'ADULT') }),
  );
  const i = (r.Item ?? {}) as Record<string, number>;
  return {
    available: i['available'] ?? 0,
    allocated: i['allocated'] ?? 0,
    committed: i['committed'] ?? 0,
    total: (i['available'] ?? 0) + (i['allocated'] ?? 0) + (i['committed'] ?? 0),
  };
}

async function main() {
  console.log(c.bold('\nBlanket Run — golden path (§10, 18 Dec 20:00)'));
  console.log(c.dim(`  region=${region}  table=${TABLE}`));
  console.log(c.dim(`  chain: intake → bundle → request → claim → run → deliver\n`));

  const before = await stockRow();
  console.log(c.dim(`  JACKET/ADULT at ${HUB} before: ${JSON.stringify(before)}\n`));

  // ── 1. Intake (Kinjal) ─────────────────────────────────────────────────────
  console.log(c.cyan('  1. createDonationIntake — Kinjal, W1'));
  const intake = await call('createDonationIntakeFunctionName', {
    hubId: HUB, category: 'JACKET', size: 'ADULT', condition: 'NEW',
    qty: QTY + 5, actor: 'golden-path',
  });
  check('intake succeeds', intake.ok, intake.error?.message ?? '');
  const afterIntake = await stockRow();
  check('available rose by exactly the intake qty',
    afterIntake.available === before.available + QTY + 5,
    `${before.available} → ${afterIntake.available}`);

  // WORN must NOT land in available (§5: only NEW|GOOD are dispatchable).
  const worn = await call('createDonationIntakeFunctionName', {
    hubId: HUB, category: 'JACKET', size: 'ADULT', condition: 'WORN', qty: 7, actor: 'golden-path',
  });
  const afterWorn = await stockRow();
  check('WORN intake does not enter available', worn.ok && afterWorn.available === afterIntake.available,
    `available still ${afterWorn.available}`);

  // ── 2. Bundle (Kinjal) ─────────────────────────────────────────────────────
  console.log(c.cyan('\n  2. createBundle — Kinjal, W2'));
  const bundle = await call('createBundleFunctionName', {
    hubId: HUB, items: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: QTY }]),
    actor: 'golden-path',
  });
  check('bundle created', bundle.ok, bundle.error?.message ?? '');
  const b = dataOf<{ bundleId: string; status: string; version: number }>(bundle);
  check('bundle opens as AVAILABLE v0', b?.status === 'AVAILABLE' && b?.version === 0,
    `${b?.bundleId} ${b?.status} v${b?.version}`);
  const afterBundle = await stockRow();
  check('available → allocated, nothing created or lost',
    afterBundle.available === afterWorn.available - QTY &&
    afterBundle.allocated === afterWorn.allocated + QTY &&
    afterBundle.total === afterWorn.total,
    `total ${afterWorn.total} → ${afterBundle.total}`);

  // It must be on the board.
  const board = await ddb.send(new QueryCommand({
    TableName: TABLE, IndexName: 'GSI1',
    KeyConditionExpression: 'GSI1PK = :pk',
    ExpressionAttributeValues: { ':pk': gsi1.statusPk('AVAILABLE', 'DELHI_NCR') },
  }));
  check('the bundle appears on the public board',
    (board.Items ?? []).some((i) => i['bundleId'] === b.bundleId),
    `${board.Items?.length ?? 0} bundle(s) claimable in DELHI_NCR`);

  // ── 3. Request (Parth) ─────────────────────────────────────────────────────
  console.log(c.cyan('\n  3. createRequest — Parth, W3'));
  const req = await call('createRequestFunctionName', {
    shelterId: SHELTER, items: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: QTY }]),
    priority: 'CRITICAL', actor: 'golden-path',
  });
  check('request posted', req.ok, req.error?.message ?? '');
  const r = dataOf<{ requestId: string; status: string; version: number }>(req);
  check('request opens as OPEN v0', r?.status === 'OPEN' && r?.version === 0,
    `${r?.requestId} ${r?.status} v${r?.version}`);

  // ── 4. Claim (Shikhar) — the core of the problem statement ─────────────────
  console.log(c.cyan('\n  4. claimBundle — Shikhar, W5'));
  const claim = await call('claimBundleFunctionName', {
    bundleId: b.bundleId, hubId: HUB, requestId: r.requestId, shelterId: SHELTER,
    volunteerId: VOL, volunteerName: 'Golden Path', qty: QTY,
    expectedBundleVersion: 0, expectedRequestVersion: 0,
    idempotencyKey: `golden-${Date.now()}`,
  });
  check('claim succeeds', claim.ok, claim.error?.message ?? '');
  const run = dataOf<{ runId: string }>(claim);
  const afterClaim = await stockRow();
  check('allocated → committed, total still conserved',
    afterClaim.allocated === afterBundle.allocated - QTY &&
    afterClaim.committed === afterBundle.committed + QTY &&
    afterClaim.total === afterBundle.total,
    `total ${afterClaim.total}`);

  // ── 5. Run visible, then started (Aaryaa) ─────────────────────────────────
  console.log(c.cyan('\n  5. the run is visible to the volunteer, and starting it — Aaryaa'));

  // A claim puts the run in CLAIMED, not on the road: the bundle is still on the
  // hub floor until the volunteer says otherwise (W7).
  const claimedRuns = await ddb.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
    ExpressionAttributeValues: { ':pk': `VOL#${VOL}`, ':sk': 'RUN#CLAIMED' },
  }));
  const claimedRun = (claimedRuns.Items ?? []).find((i) => i['runId'] === run.runId);
  check('the claim creates the run as CLAIMED, not already driving',
    claimedRun !== undefined && claimedRun['status'] === 'CLAIMED',
    `${(claimedRuns.Items ?? []).length} claimed run(s)`);
  check('a run that has not started carries no startedAt',
    claimedRun?.['startedAt'] === undefined && typeof claimedRun?.['claimedAt'] === 'string');

  // Delivering something you never collected is not a delivery.
  const earlyDeliver = await call('confirmDeliveryFunctionName', {
    runId: run.runId, volunteerId: VOL, shelterId: SHELTER, requestId: r.requestId, hubId: HUB,
    deliveredItems: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: 1 }]),
  });
  check('confirming a delivery before the run started is refused',
    !earlyDeliver.ok && earlyDeliver.error?.code === 'VALIDATION',
    earlyDeliver.error?.code ?? 'accepted it');

  const started = await call('startRunFunctionName', { runId: run.runId, volunteerId: VOL, actor: 'Golden Path' });
  check('startRun moves the run onto the road', started.ok, started.error?.message ?? '');
  check('...and stamps when they actually set off',
    typeof dataOf<{ startedAt: string }>(started).startedAt === 'string',
    dataOf<{ startedAt: string }>(started).startedAt ?? '');

  const runs = await ddb.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
    ExpressionAttributeValues: { ':pk': `VOL#${VOL}`, ':sk': 'RUN#IN_PROGRESS' },
  }));
  const theRun = (runs.Items ?? []).find((i) => i['runId'] === run.runId);
  check('the volunteer has exactly one run in progress', (runs.Items ?? []).length === 1,
    `${runs.Items?.length ?? 0} run(s)`);
  check('the run exists in exactly ONE status partition — it moved, not copied',
    (await ddb.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
      ExpressionAttributeValues: { ':pk': `VOL#${VOL}`, ':sk': 'RUN#' },
    }))).Items?.filter((i) => i['runId'] === run.runId).length === 1);
  check('a second startRun is reported as already started, not as a fresh departure',
    await (async () => {
      const again = await call('startRunFunctionName', { runId: run.runId, volunteerId: VOL });
      return again.ok && dataOf<{ alreadyStarted: boolean }>(again).alreadyStarted === true;
    })());
  check('the hub ledger records the departure (§2.2)', await (async () => {
    const led = await ddb.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': `LEDGER#${HUB}` },
    }));
    return (led.Items ?? []).some((e) => e['type'] === 'RUN_STARTED' && e['runId'] === run.runId);
  })());
  check('...and moves no stock: custody changed, counters did not', await (async () => {
    const now = await stockRow();
    return now.allocated === afterClaim.allocated
      && now.committed === afterClaim.committed
      && now.total === afterClaim.total;
  })());
  check('the run carries its stops embedded, no second read (§5)',
    Array.isArray(theRun?.['stops']) && (theRun!['stops'] as unknown[]).length >= 2,
    `${(theRun?.['stops'] as unknown[] | undefined)?.length ?? 0} stops`);
  check('the bundle has left the AVAILABLE board partition', await (async () => {
    const b2 = await ddb.send(new QueryCommand({
      TableName: TABLE, IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: { ':pk': gsi1.statusPk('AVAILABLE', 'DELHI_NCR') },
    }));
    return !(b2.Items ?? []).some((i) => i['bundleId'] === b.bundleId);
  })());

  // ── 6. Amendment (Parth) — the SECOND graded requirement ───────────────────
  console.log(c.cyan('\n  6. amendRequest — Parth, W8 (second graded requirement)'));
  // The request is still v0 after the claim, and that is deliberate: claiming is
  // not editing the shelter's order, so a claim must not invalidate a form the
  // shelter already has open. Safety does not rest on the version here —
  // amendRequest reads committedQty live and refuses to cut below it.
  const cut = await call('amendRequestFunctionName', {
    shelterId: SHELTER, requestId: r.requestId,
    items: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: 5 }]),
    expectedVersion: 0, actor: 'shelter-staff',
  });
  check('an amendment below what is already in transit is REFUSED',
    !cut.ok && cut.error?.code === 'REQUEST_CHANGED', cut.error?.code ?? 'accepted (wrong)');

  const amend = await call('amendRequestFunctionName', {
    shelterId: SHELTER, requestId: r.requestId,
    items: JSON.stringify([
      { category: 'JACKET', size: 'ADULT', qty: QTY },
      { category: 'BLANKET', size: 'CHILD', qty: 10 },
    ]),
    expectedVersion: 0, actor: 'shelter-staff',
  });
  check('a legitimate amendment succeeds', amend.ok, amend.error?.message ?? '');
  const am = dataOf<{ version: number; diff: unknown[]; summary: string }>(amend);
  check('version was bumped — claimBundle item (b) depends on this', am?.version === 1, `v${am?.version}`);
  check('an amendment with cargo in a van is marked AMENDED, not OPEN',
    (am as unknown as { status?: string })?.status === 'AMENDED',
    (am as unknown as { status?: string })?.status ?? '');
  check('the volunteer is told WHAT changed, not that something changed',
    Array.isArray(am?.diff) && am.diff.length === 1 && /blanket/i.test(am?.summary ?? ''),
    am?.summary ?? '');

  const stale = await call('amendRequestFunctionName', {
    shelterId: SHELTER, requestId: r.requestId,
    items: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: QTY }]),
    expectedVersion: 0, actor: 'shelter-staff',
  });
  check('a second edit from a stale version is rejected',
    !stale.ok && stale.error?.code === 'STALE_VERSION', stale.error?.code ?? 'accepted (wrong)');

  // ── 7. Delivery (Parth) — reality wins over plan ──────────────────────────
  console.log(c.cyan('\n  7. confirmDelivery — Parth, W7'));
  const shortBy = 5;
  const deliver = await call('confirmDeliveryFunctionName', {
    runId: run.runId, volunteerId: VOL, shelterId: SHELTER, requestId: r.requestId, hubId: HUB,
    deliveredItems: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: QTY - shortBy }]),
    receivedBy: 'Shelter staff — golden path',
  });
  check('delivery confirmed', deliver.ok, deliver.error?.message ?? '');
  const d = dataOf<{ variance: number; returnedToAvailable: number; requestStatus: string }>(deliver);
  check('a short delivery is recorded as a variance, not silently reconciled',
    d?.variance === -shortBy, `variance ${d?.variance}`);
  check('the undelivered remainder returns to available, never vanishes',
    d?.returnedToAvailable === shortBy, `${d?.returnedToAvailable} back to available`);

  const afterDeliver = await stockRow();
  check('committed drained to zero for this run',
    afterDeliver.committed === afterClaim.committed - QTY,
    `committed ${afterClaim.committed} → ${afterDeliver.committed}`);

  // §5 THE INVARIANT. Delivered goods leave the stock row, so the delivered
  // quantity must be added back from the ledger for the sum to balance.
  const ledger = await ddb.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'PK = :pk',
    ExpressionAttributeValues: { ':pk': `LEDGER#${HUB}` },
  }));
  const deliveredFromLedger = (ledger.Items ?? [])
    .filter((e) => e['type'] === 'DELIVERED' && e['runId'] === run.runId)
    .reduce((s, e) => s + Math.abs(Number(e['delta'] ?? 0)), 0);

  check('§5 invariant: available + allocated + committed + delivered is conserved',
    afterDeliver.total + deliveredFromLedger === before.total + QTY + 5,
    `${afterDeliver.total} + ${deliveredFromLedger} delivered == ${before.total} + ${QTY + 5} intake`);

  check('the run moved IN_PROGRESS → DELIVERED and exists exactly once', await (async () => {
    const all = await ddb.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
      ExpressionAttributeValues: { ':pk': `VOL#${VOL}`, ':sk': 'RUN#' },
    }));
    const mine = (all.Items ?? []).filter((i) => i['runId'] === run.runId);
    return mine.length === 1 && mine[0]!['status'] === 'DELIVERED';
  })());

  // ── 8. splitBundle (Kinjal, W2b) ───────────────────────────────────────────
  //
  // Added last, on a bundle of its own, so the seven sections above keep
  // testing exactly what they tested before. The headline assertion is the
  // NEGATIVE one: a split must move no stock whatsoever.
  console.log(c.cyan('\n  8. splitBundle — Kinjal, W2b'));

  const beforeSplit = await stockRow();
  const splitSrc = await call('createBundleFunctionName', {
    hubId: HUB, items: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: 6 }]),
    actor: 'golden-path',
  });
  check('a bundle to split was created', splitSrc.ok, splitSrc.error?.message ?? '');
  const src = dataOf<{ bundleId: string }>(splitSrc);

  const afterSrcBundle = await stockRow();
  const split = await call('splitBundleFunctionName', {
    bundleId: src.bundleId, hubId: HUB,
    items: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: 2 }]),
    actor: 'golden-path',
  });
  check('split succeeds', split.ok, split.error?.message ?? '');
  const sp = dataOf<{ newBundleId: string; takenQty: number; remainderQty: number }>(split);
  check('it reports 2 taken and 4 left',
    sp?.takenQty === 2 && sp?.remainderQty === 4,
    `took ${sp?.takenQty}, left ${sp?.remainderQty}`);

  const afterSplit = await stockRow();
  check('★ a split moves NO stock — every counter is byte-identical',
    afterSplit.available === afterSrcBundle.available &&
    afterSplit.allocated === afterSrcBundle.allocated &&
    afterSplit.committed === afterSrcBundle.committed,
    `allocated ${afterSrcBundle.allocated} → ${afterSplit.allocated}`);
  check('§5 invariant survives the split untouched',
    afterSplit.total === afterSrcBundle.total,
    `total ${afterSrcBundle.total}`);

  const newB = await ddb.send(new GetCommand({
    TableName: TABLE, Key: key.bundle(HUB, sp.newBundleId),
  }));
  const nb = (newB.Item ?? {}) as Record<string, unknown>;
  check('the carved-off bundle exists, AVAILABLE, v0',
    nb['status'] === 'AVAILABLE' && nb['version'] === 0 && nb['totalQty'] === 2,
    `${sp?.newBundleId} qty=${String(nb['totalQty'])}`);
  check('it records where it came from',
    nb['splitFrom'] === src.bundleId, `splitFrom=${String(nb['splitFrom'])}`);

  const oldB = await ddb.send(new GetCommand({
    TableName: TABLE, Key: key.bundle(HUB, src.bundleId),
  }));
  const ob = (oldB.Item ?? {}) as Record<string, unknown>;
  check('the original shrank to 4 and bumped its version',
    ob['totalQty'] === 4 && (ob['version'] as number) === 1,
    `qty=${String(ob['totalQty'])} v${String(ob['version'])}`);

  const boardAfterSplit = await ddb.send(new QueryCommand({
    TableName: TABLE, IndexName: 'GSI1',
    KeyConditionExpression: 'GSI1PK = :pk',
    ExpressionAttributeValues: { ':pk': gsi1.statusPk('AVAILABLE', 'DELHI_NCR') },
  }));
  const ids = (boardAfterSplit.Items ?? []).map((i) => i['bundleId']);
  check('BOTH halves are claimable on the board',
    ids.includes(src.bundleId) && ids.includes(sp.newBundleId),
    `${ids.length} bundle(s) available`);

  const splitLedger = await ddb.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'PK = :pk',
    ExpressionAttributeValues: { ':pk': `LEDGER#${HUB}` },
    ScanIndexForward: false, Limit: 25,
  }));
  const ev = (splitLedger.Items ?? []).find((i) => i['type'] === 'BUNDLE_SPLIT');
  check('a BUNDLE_SPLIT event was written with a zero delta',
    !!ev && ev['delta'] === 0, ev ? String(ev['reason']) : 'no event');

  // The three refusals, each a typed error rather than a crash.
  const tooMuch = await call('splitBundleFunctionName', {
    bundleId: src.bundleId, hubId: HUB,
    items: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: 99 }]),
  });
  check('splitting more than it holds is refused',
    !tooMuch.ok && tooMuch.error?.code === 'VALIDATION', tooMuch.error?.message ?? '');

  const everything = await call('splitBundleFunctionName', {
    bundleId: src.bundleId, hubId: HUB,
    items: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: 4 }]),
  });
  check('splitting the whole bundle is refused — that is a rename',
    !everything.ok && everything.error?.code === 'VALIDATION', everything.error?.message ?? '');

  const claimedSplit = await call('splitBundleFunctionName', {
    bundleId: b.bundleId, hubId: HUB,
    items: JSON.stringify([{ category: 'JACKET', size: 'ADULT', qty: 1 }]),
  });
  check('a bundle that is no longer available cannot be split',
    !claimedSplit.ok && claimedSplit.error?.code === 'ALREADY_CLAIMED',
    claimedSplit.error?.code ?? '');

  const stillClean = await stockRow();
  // createBundle moved 6 available -> allocated, which conserves the total;
  // the split and the three refusals moved nothing at all. So the total is the
  // same number it was before any of section 8 ran.
  check('★ after a split and three refusals, the SKU total is unchanged',
    stillClean.total === beforeSplit.total,
    `total ${beforeSplit.total} → ${stillClean.total}`);

  // ── Result ─────────────────────────────────────────────────────────────────
  const failed = checks.filter((x) => !x.pass);
  console.log();
  if (failed.length === 0) {
    console.log(c.green(c.bold(`  GOLDEN PATH PASSED — ${checks.length}/${checks.length} checks\n`)));
  } else {
    console.log(c.red(c.bold(`  ${failed.length} of ${checks.length} CHECK(S) FAILED\n`)));
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(c.red(`\n  harness error: ${e?.message ?? e}\n`));
  process.exitCode = 1;
});
