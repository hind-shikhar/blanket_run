/**
 * scripts/edge-cases.ts — the boundary conditions, against the deployed Lambdas.
 *
 * golden-path.ts proves the HAPPY chain. race.ts proves contention. Neither
 * proves what happens when someone sends nonsense, or sends something
 * reasonable at the wrong moment — and §13's definition of done says a
 * feature is done when "its failure path renders a specific recovery UI, and
 * the code it returns is one of the seven in errors.ts".
 *
 * So every row below asserts a SPECIFIC typed code, never merely "it failed".
 * A mutation that rejects bad input with the wrong code is a bug here, because
 * the screen keys its recovery UI off that code.
 *
 *   npm run edge
 *
 * Runs against its own hub and shelter so it cannot disturb a seeded demo.
 */

import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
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
const region = out.region;
const TABLE = out.blanketRunTableName;
const lambda = new LambdaClient({ region });
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
  marshallOptions: { removeUndefinedValues: true },
});

interface Envelope {
  ok: boolean;
  data: unknown;
  error: { code: string; message: string; context: unknown } | null;
}

async function call(fnKey: string, args: Record<string, unknown>): Promise<Envelope> {
  const fn = out[fnKey];
  if (!fn) throw new Error(`${fnKey} missing from amplify_outputs.json`);
  const res = await lambda.send(
    new InvokeCommand({ FunctionName: fn, Payload: Buffer.from(JSON.stringify({ arguments: args })) }),
  );
  const body = JSON.parse(Buffer.from(res.Payload!).toString());
  if (body?.errorType) {
    // An unhandled throw is itself a finding: §6 says never throw across the
    // AppSync boundary, because the client then has no code to switch on.
    return { ok: false, data: null, error: { code: `UNHANDLED_THROW:${body.errorType}`, message: String(body.errorMessage), context: null } };
  }
  return body as Envelope;
}

const dataOf = <T>(e: Envelope): T =>
  (typeof e.data === 'string' ? (JSON.parse(e.data || 'null') as T) : (e.data as T));

const results: Array<{ group: string; label: string; pass: boolean; detail: string }> = [];
let group = '';
function check(label: string, pass: boolean, detail = '') {
  results.push({ group, label, pass, detail });
  console.log(`  ${pass ? c.green('PASS') : c.red('FAIL')}  ${label}${detail ? c.dim('  ' + detail) : ''}`);
}
function section(name: string) {
  group = name;
  console.log(c.cyan(`\n  ${name}`));
}

/** Asserts the envelope failed with exactly this code. */
function expectCode(label: string, e: Envelope, code: string) {
  const got = e.ok ? 'OK (succeeded)' : (e.error?.code ?? 'no code');
  check(label, !e.ok && e.error?.code === code, `expected ${code}, got ${got}`);
  return e;
}

const HUB = 'H-EDGE';
const SHELTER = 'S-EDGE';
/**
 * A city of its own, NOT DELHI_NCR.
 *
 * Every board read is partitioned by city — `STATUS#AVAILABLE#<city>` for
 * bundles, `ORG#HUB#<city>` for the hub picker — and createBundle inherits the
 * city from its hub. Run this against DELHI_NCR and "Edge Case Hub" joins the
 * hub dropdown and its throwaway bundles appear on the volunteer board, in the
 * middle of a demo. Partitioning the whole probe into its own city keeps it
 * completely invisible to the seeded data.
 */
const CITY = 'EDGE_TEST';
const VOL = 'V-EDGE';

async function stock(cat: string, size: string) {
  const r = await ddb.send(
    new GetCommand({ TableName: TABLE, Key: key.hubStock(HUB, cat as never, size as never) }),
  );
  const i = (r.Item ?? {}) as Record<string, number>;
  return {
    available: i['available'] ?? 0,
    allocated: i['allocated'] ?? 0,
    committed: i['committed'] ?? 0,
  };
}

async function setup() {
  // A hub and a shelter of our own, so a seeded demo is never disturbed.
  await ddb.send(new PutCommand({
    TableName: TABLE,
    Item: {
      ...key.hub(HUB), ...gsi1.org('HUB', CITY, 'Edge Case Hub'),
      hubId: HUB, name: 'Edge Case Hub', city: CITY,
      address: 'Edge Case Lane', lat: 28.61, lng: 77.21,
    },
  }));
  await ddb.send(new PutCommand({
    TableName: TABLE,
    Item: {
      ...key.shelter(SHELTER), ...gsi1.org('SHELTER', CITY, 'Edge Case Shelter'),
      shelterId: SHELTER, name: 'Edge Case Shelter', city: CITY,
      address: 'Edge Case Road', lat: 28.62, lng: 77.22, beds: 10,
    },
  }));
}

async function main() {
  console.log(c.bold('\nBlanket Run — edge cases against the deployed Lambdas'));
  console.log(c.dim(`  region=${region}  table=${TABLE}  city=${CITY} (isolated from the seeded board)\n`));
  await setup();

  // ── Input validation ─────────────────────────────────────────────────────
  section('1. Input the catalogue must refuse (§5: keep it small)');

  expectCode('intake with qty 0 is refused',
    await call('createDonationIntakeFunctionName',
      { hubId: HUB, category: 'BLANKET', size: 'ADULT', condition: 'NEW', qty: 0 }), 'VALIDATION');

  expectCode('intake with a negative qty is refused',
    await call('createDonationIntakeFunctionName',
      { hubId: HUB, category: 'BLANKET', size: 'ADULT', condition: 'NEW', qty: -5 }), 'VALIDATION');

  expectCode('intake with a fractional qty is refused',
    await call('createDonationIntakeFunctionName',
      { hubId: HUB, category: 'BLANKET', size: 'ADULT', condition: 'NEW', qty: 2.5 }), 'VALIDATION');

  expectCode('a category outside the catalogue is refused',
    await call('createDonationIntakeFunctionName',
      { hubId: HUB, category: 'SPACESUIT', size: 'ADULT', condition: 'NEW', qty: 5 }), 'VALIDATION');

  expectCode('intake into a hub that does not exist is refused',
    await call('createDonationIntakeFunctionName',
      { hubId: 'H-NOPE', category: 'BLANKET', size: 'ADULT', condition: 'NEW', qty: 5 }), 'NOT_FOUND');

  expectCode('a bundle with no line items is refused',
    await call('createBundleFunctionName', { hubId: HUB, items: JSON.stringify([]) }), 'VALIDATION');

  expectCode('a bundle whose items are not JSON is refused',
    await call('createBundleFunctionName', { hubId: HUB, items: 'not json at all' }), 'VALIDATION');

  // ── Stock transitions ────────────────────────────────────────────────────
  section('2. Stock transitions (§5)');

  const before = await stock('BLANKET', 'ADULT');
  await call('createDonationIntakeFunctionName',
    { hubId: HUB, category: 'BLANKET', size: 'ADULT', condition: 'GOOD', qty: 50, actor: 'edge' });
  await call('createDonationIntakeFunctionName',
    { hubId: HUB, category: 'JACKET', size: 'ADULT', condition: 'GOOD', qty: 20, actor: 'edge' });
  const afterIntake = await stock('BLANKET', 'ADULT');
  check('intake raises available by exactly the qty', afterIntake.available === before.available + 50,
    `${before.available} → ${afterIntake.available}`);

  const wornBefore = await stock('BLANKET', 'ADULT');
  const worn = await call('createDonationIntakeFunctionName',
    { hubId: HUB, category: 'BLANKET', size: 'ADULT', condition: 'WORN', qty: 11, actor: 'edge' });
  const wornAfter = await stock('BLANKET', 'ADULT');
  check('WORN goods are logged but never become dispatchable',
    worn.ok && wornAfter.available === wornBefore.available,
    `available still ${wornAfter.available}`);

  const tooBig = await call('createBundleFunctionName', {
    hubId: HUB,
    items: JSON.stringify([{ category: 'BLANKET', size: 'ADULT', qty: 100000 }]),
  });
  expectCode('a bundle larger than the shelf is refused', tooBig, 'INSUFFICIENT_STOCK');
  const ctx = (tooBig.error?.context ?? {}) as { availableQty?: number };
  check('...and it reports the REAL number, so the UI can offer to cap it',
    typeof ctx.availableQty === 'number', `availableQty=${ctx.availableQty}`);

  // Two lines, same SKU: DynamoDB rejects two writes to one item in one
  // transaction, so these must be merged rather than passed through.
  const dupe = await call('createBundleFunctionName', {
    hubId: HUB,
    items: JSON.stringify([
      { category: 'BLANKET', size: 'ADULT', qty: 3 },
      { category: 'BLANKET', size: 'ADULT', qty: 4 },
    ]),
    actor: 'edge',
  });
  check('two lines of the same SKU are merged, not rejected by DynamoDB',
    dupe.ok && dataOf<{ totalQty: number }>(dupe)?.totalQty === 7,
    `totalQty=${dataOf<{ totalQty: number }>(dupe)?.totalQty}`);

  // ── The claim ────────────────────────────────────────────────────────────
  section('3. claimBundle — the graded path (§3.1)');

  const bundleRes = await call('createBundleFunctionName', {
    hubId: HUB,
    items: JSON.stringify([
      { category: 'BLANKET', size: 'ADULT', qty: 10 },
      { category: 'JACKET', size: 'ADULT', qty: 5 },
    ]),
    actor: 'edge',
  });
  const bundle = dataOf<{ bundleId: string; totalQty: number }>(bundleRes);

  const reqRes = await call('createRequestFunctionName', {
    shelterId: SHELTER,
    items: JSON.stringify([
      { category: 'BLANKET', size: 'ADULT', qty: 10 },
      { category: 'JACKET', size: 'ADULT', qty: 5 },
    ]),
    priority: 'HIGH', actor: 'edge',
  });
  const req = dataOf<{ requestId: string }>(reqRes);

  const claimArgs = (over: Record<string, unknown> = {}) => ({
    bundleId: bundle.bundleId, hubId: HUB, requestId: req.requestId, shelterId: SHELTER,
    volunteerId: VOL, volunteerName: 'Edge', qty: 15,
    expectedBundleVersion: 0, expectedRequestVersion: 0,
    idempotencyKey: `edge-${Date.now()}-${Math.random()}`,
    ...over,
  });

  expectCode('claiming a bundle that does not exist is a lost race, not a crash',
    await call('claimBundleFunctionName', claimArgs({ bundleId: 'B-NOPE' })), 'ALREADY_CLAIMED');

  expectCode('a quantity the bundle does not hold is refused, not guessed at',
    await call('claimBundleFunctionName', claimArgs({ qty: 3 })), 'STALE_VERSION');

  expectCode('a stale bundle version loses the race',
    await call('claimBundleFunctionName', claimArgs({ expectedBundleVersion: 99 })), 'ALREADY_CLAIMED');

  const staleReq = expectCode('a stale request version is REQUEST_CHANGED',
    await call('claimBundleFunctionName', claimArgs({ expectedRequestVersion: 99 })), 'REQUEST_CHANGED');
  const srCtx = (staleReq.error?.context ?? {}) as { currentVersion?: number };
  check('...carrying the version to re-read, which the Amendment Card needs',
    typeof srCtx.currentVersion === 'number', `currentVersion=${srCtx.currentVersion}`);

  const idem = `edge-replay-${Date.now()}`;
  const win = await call('claimBundleFunctionName', claimArgs({ idempotencyKey: idem }));
  check('the first honest claim wins', win.ok, dataOf<{ runId: string }>(win)?.runId ?? '');
  const runId = dataOf<{ runId: string }>(win)?.runId;

  const afterClaim = await Promise.all([stock('BLANKET', 'ADULT'), stock('JACKET', 'ADULT')]);
  check('a two-SKU bundle moves BOTH lines allocated → committed',
    afterClaim[0].committed >= 10 && afterClaim[1].committed >= 5,
    `blanket committed=${afterClaim[0].committed}, jacket committed=${afterClaim[1].committed}`);

  const replay = await call('claimBundleFunctionName', claimArgs({ idempotencyKey: idem }));
  check('replaying the key returns the ORIGINAL run, not a second one',
    replay.ok && dataOf<{ runId: string; replayed: boolean }>(replay)?.runId === runId,
    `${dataOf<{ runId: string }>(replay)?.runId} vs ${runId}`);
  check('...and says so, rather than pretending it just happened',
    dataOf<{ replayed: boolean }>(replay)?.replayed === true);

  const lost = expectCode('a second volunteer is told the bundle is gone',
    await call('claimBundleFunctionName', claimArgs({ volunteerId: 'V-EDGE-2', volunteerName: 'Other' })),
    'ALREADY_CLAIMED');
  const lctx = (lost.error?.context ?? {}) as { claimedBy?: string; claimedAt?: string };
  check('...told WHO won and WHEN, which is the whole of §2.7',
    !!lctx.claimedBy && !!lctx.claimedAt, `${lctx.claimedBy} at ${lctx.claimedAt}`);

  // ── Amendment ────────────────────────────────────────────────────────────
  section('4. amendRequest — the second graded path (§3.3)');

  expectCode('amending from a version you never saw is refused',
    await call('amendRequestFunctionName', {
      shelterId: SHELTER, requestId: req.requestId, expectedVersion: 42,
      items: JSON.stringify([{ category: 'BLANKET', size: 'ADULT', qty: 12 }]),
    }), 'STALE_VERSION');

  expectCode('an amendment that changes nothing is refused',
    await call('amendRequestFunctionName', {
      shelterId: SHELTER, requestId: req.requestId, expectedVersion: 0,
      items: JSON.stringify([
        { category: 'BLANKET', size: 'ADULT', qty: 10 },
        { category: 'JACKET', size: 'ADULT', qty: 5 },
      ]),
    }), 'VALIDATION');

  const cut = expectCode('cutting below what is already in a van is refused',
    await call('amendRequestFunctionName', {
      shelterId: SHELTER, requestId: req.requestId, expectedVersion: 0,
      items: JSON.stringify([{ category: 'BLANKET', size: 'ADULT', qty: 1 }]),
    }), 'REQUEST_CHANGED');
  const cctx = (cut.error?.context ?? {}) as { floor?: number };
  check('...and the shelter is told exactly how much is on the road',
    typeof cctx.floor === 'number', `floor=${cctx.floor}`);

  const amend = await call('amendRequestFunctionName', {
    shelterId: SHELTER, requestId: req.requestId, expectedVersion: 0,
    items: JSON.stringify([
      { category: 'BLANKET', size: 'ADULT', qty: 10 },
      { category: 'JACKET', size: 'ADULT', qty: 5 },
      { category: 'BLANKET', size: 'CHILD', qty: 4 },
    ]),
    actor: 'edge',
  });
  const am = dataOf<{ version: number; status: string; summary: string }>(amend);
  check('a legitimate amendment succeeds and bumps the version', amend.ok && am?.version === 1,
    `v${am?.version}`);
  check('with cargo in a van the request is AMENDED, not OPEN', am?.status === 'AMENDED', am?.status);
  check('the volunteer is told WHAT changed, not that something changed',
    !!am?.summary && /child/i.test(am.summary), am?.summary ?? '');

  // ── Delivery ─────────────────────────────────────────────────────────────
  section('5. startRun — leaving the hub is its own fact (W7)');

  expectCode('starting a run that does not exist is refused',
    await call('startRunFunctionName', { runId: 'R-NO-SUCH-RUN', volunteerId: VOL }), 'NOT_FOUND');

  expectCode('starting someone else\'s run is refused',
    await call('startRunFunctionName', { runId, volunteerId: 'V-SOMEONE-ELSE' }), 'NOT_FOUND');

  expectCode('a delivery before the run has started is refused',
    await call('confirmDeliveryFunctionName', {
      runId, volunteerId: VOL, shelterId: SHELTER, requestId: req.requestId, hubId: HUB,
      deliveredItems: JSON.stringify([{ category: 'BLANKET', size: 'ADULT', qty: 1 }]),
    }), 'VALIDATION');

  const committedBeforeStart = await Promise.all([stock('BLANKET', 'ADULT'), stock('JACKET', 'ADULT')]);
  const start = await call('startRunFunctionName', { runId, volunteerId: VOL, actor: 'Edge volunteer' });
  check('the volunteer reports they have collected it', start.ok, start.error?.message ?? '');
  check('...and the departure time is recorded',
    typeof dataOf<{ startedAt: string }>(start)?.startedAt === 'string');

  const committedAfterStart = await Promise.all([stock('BLANKET', 'ADULT'), stock('JACKET', 'ADULT')]);
  check('starting a run moves no stock — custody is not a counter',
    committedAfterStart.every((s, i) =>
      s.committed === committedBeforeStart[i]!.committed
      && s.available === committedBeforeStart[i]!.available
      && s.allocated === committedBeforeStart[i]!.allocated),
    `committed ${committedAfterStart.map((s) => s.committed).join('/')}`);

  const restart = await call('startRunFunctionName', { runId, volunteerId: VOL });
  check('a second tap on a bad connection is a success, not an error',
    restart.ok && dataOf<{ alreadyStarted: boolean }>(restart)?.alreadyStarted === true,
    restart.error?.code ?? 'alreadyStarted');

  check('the run exists in exactly one status partition after starting', await (async () => {
    const q = await ddb.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
      ExpressionAttributeValues: { ':pk': `VOL#${VOL}`, ':sk': 'RUN#' },
    }));
    return (q.Items ?? []).filter((i) => i['runId'] === runId).length === 1;
  })());

  section('6. confirmDelivery — reality beats plan (§2.4)');

  expectCode('delivering more than the van is carrying is refused',
    await call('confirmDeliveryFunctionName', {
      runId, volunteerId: VOL, shelterId: SHELTER, requestId: req.requestId, hubId: HUB,
      deliveredItems: JSON.stringify([{ category: 'BLANKET', size: 'ADULT', qty: 9999 }]),
    }), 'VALIDATION');

  expectCode('confirming a run that is not yours is refused',
    await call('confirmDeliveryFunctionName', {
      runId, volunteerId: 'V-SOMEONE-ELSE', shelterId: SHELTER, requestId: req.requestId, hubId: HUB,
      deliveredItems: JSON.stringify([{ category: 'BLANKET', size: 'ADULT', qty: 1 }]),
    }), 'NOT_FOUND');

  expectCode('an empty delivery is refused rather than silently closing the run',
    await call('confirmDeliveryFunctionName', {
      runId, volunteerId: VOL, shelterId: SHELTER, requestId: req.requestId, hubId: HUB,
      deliveredItems: JSON.stringify([]),
    }), 'VALIDATION');

  const availBefore = (await stock('BLANKET', 'ADULT')).available;
  const deliver = await call('confirmDeliveryFunctionName', {
    runId, volunteerId: VOL, shelterId: SHELTER, requestId: req.requestId, hubId: HUB,
    deliveredItems: JSON.stringify([
      { category: 'BLANKET', size: 'ADULT', qty: 7 },
      { category: 'JACKET', size: 'ADULT', qty: 5 },
    ]),
    receivedBy: 'Edge staff',
  });
  const d = dataOf<{ variance: number; returnedToAvailable: number }>(deliver);
  check('a short delivery is accepted', deliver.ok, deliver.error?.message ?? '');
  check('...recorded as a variance, not quietly reconciled', d?.variance === -3, `variance=${d?.variance}`);
  check('...with the remainder returned to the hub, never vanished',
    d?.returnedToAvailable === 3, `${d?.returnedToAvailable} back`);
  const availAfter = (await stock('BLANKET', 'ADULT')).available;
  check('...and the hub actually sees it back on the shelf',
    availAfter === availBefore + 3, `${availBefore} → ${availAfter}`);
  const drained = await Promise.all([stock('BLANKET', 'ADULT'), stock('JACKET', 'ADULT')]);
  check('committed drains to zero on BOTH SKUs of the run',
    drained[0].committed === 0 && drained[1].committed === 0,
    `blanket=${drained[0].committed} jacket=${drained[1].committed}`);

  expectCode('confirming the same delivery twice is refused',
    await call('confirmDeliveryFunctionName', {
      runId, volunteerId: VOL, shelterId: SHELTER, requestId: req.requestId, hubId: HUB,
      deliveredItems: JSON.stringify([{ category: 'BLANKET', size: 'ADULT', qty: 1 }]),
    }), 'NOT_FOUND');

  // ── splitBundle (W2b) ─────────────────────────────────────────────────────
  section('splitBundle — carving a bundle without moving a single unit');

  await call('createDonationIntakeFunctionName', {
    hubId: HUB, category: 'SLEEPING_BAG', size: 'ADULT', condition: 'NEW', qty: 30,
  });
  const sbSrc = dataOf<{ bundleId: string }>(await call('createBundleFunctionName', {
    hubId: HUB,
    items: JSON.stringify([
      { category: 'SLEEPING_BAG', size: 'ADULT', qty: 20 },
      { category: 'BLANKET', size: 'ADULT', qty: 4 },
    ]),
  }));

  const sbBefore = await stock('SLEEPING_BAG', 'ADULT');

  expectCode('a line the bundle does not hold is refused',
    await call('splitBundleFunctionName', {
      bundleId: sbSrc.bundleId, hubId: HUB,
      items: JSON.stringify([{ category: 'JACKET', size: 'INFANT', qty: 1 }]),
    }), 'VALIDATION');

  expectCode('more than the line holds is refused',
    await call('splitBundleFunctionName', {
      bundleId: sbSrc.bundleId, hubId: HUB,
      items: JSON.stringify([{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 21 }]),
    }), 'VALIDATION');

  expectCode('taking every line in full is refused',
    await call('splitBundleFunctionName', {
      bundleId: sbSrc.bundleId, hubId: HUB,
      items: JSON.stringify([
        { category: 'SLEEPING_BAG', size: 'ADULT', qty: 20 },
        { category: 'BLANKET', size: 'ADULT', qty: 4 },
      ]),
    }), 'VALIDATION');

  expectCode('a zero quantity is refused by the catalogue parser',
    await call('splitBundleFunctionName', {
      bundleId: sbSrc.bundleId, hubId: HUB,
      items: JSON.stringify([{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 0 }]),
    }), 'VALIDATION');

  expectCode('a negative quantity is refused',
    await call('splitBundleFunctionName', {
      bundleId: sbSrc.bundleId, hubId: HUB,
      items: JSON.stringify([{ category: 'SLEEPING_BAG', size: 'ADULT', qty: -5 }]),
    }), 'VALIDATION');

  expectCode('duplicate lines are merged BEFORE the bound is checked',
    await call('splitBundleFunctionName', {
      bundleId: sbSrc.bundleId, hubId: HUB,
      items: JSON.stringify([
        { category: 'SLEEPING_BAG', size: 'ADULT', qty: 15 },
        { category: 'SLEEPING_BAG', size: 'ADULT', qty: 15 },
      ]),
    }), 'VALIDATION');

  expectCode('an unknown bundle is NOT_FOUND, not a crash',
    await call('splitBundleFunctionName', {
      bundleId: 'B-NOPE', hubId: HUB,
      items: JSON.stringify([{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 1 }]),
    }), 'NOT_FOUND');

  const sbAfterRefusals = await stock('SLEEPING_BAG', 'ADULT');
  check('seven refusals moved no stock whatsoever',
    sbAfterRefusals.available === sbBefore.available &&
    sbAfterRefusals.allocated === sbBefore.allocated &&
    sbAfterRefusals.committed === sbBefore.committed,
    `allocated ${sbBefore.allocated} → ${sbAfterRefusals.allocated}`);

  const sbOk = await call('splitBundleFunctionName', {
    bundleId: sbSrc.bundleId, hubId: HUB,
    items: JSON.stringify([{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 8 }]),
  });
  check('a legal split succeeds', sbOk.ok, sbOk.error?.message ?? '');
  const sbData = dataOf<{ newBundleId: string; takenQty: number; remainderQty: number }>(sbOk);
  check('8 taken, 16 left across two lines',
    sbData?.takenQty === 8 && sbData?.remainderQty === 16,
    `took ${sbData?.takenQty}, left ${sbData?.remainderQty}`);

  const sbAfterSplit = await stock('SLEEPING_BAG', 'ADULT');
  check('★ the successful split moved no stock either',
    sbAfterSplit.available === sbBefore.available &&
    sbAfterSplit.allocated === sbBefore.allocated &&
    sbAfterSplit.committed === sbBefore.committed,
    `allocated still ${sbAfterSplit.allocated}`);

  // Splitting the same bundle twice is fine — but the SECOND split must see the
  // version the first one bumped. This is the concurrency story in miniature.
  const sbAgain = await call('splitBundleFunctionName', {
    bundleId: sbSrc.bundleId, hubId: HUB,
    items: JSON.stringify([{ category: 'BLANKET', size: 'ADULT', qty: 2 }]),
  });
  check('a second split of the same bundle also succeeds', sbAgain.ok,
    sbAgain.error?.message ?? '');
  const sbAgainData = dataOf<{ remainderQty: number }>(sbAgain);
  check('the remainder tracks both splits: 24 - 8 - 2 = 14',
    sbAgainData?.remainderQty === 14, `left ${sbAgainData?.remainderQty}`);

  // ── Report ───────────────────────────────────────────────────────────────
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${'─'.repeat(70)}`);
  if (failed.length === 0) {
    console.log(c.green(c.bold(`  ALL ${results.length} EDGE CASES PASSED\n`)));
  } else {
    console.log(c.red(c.bold(`  ${failed.length} of ${results.length} FAILED`)));
    for (const f of failed) console.log(c.red(`    ${f.group} — ${f.label}  ${f.detail}`));
    console.log();
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error((e as Error).stack ?? (e as Error).message);
  process.exit(1);
});
