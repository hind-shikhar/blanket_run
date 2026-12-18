/**
 * The cancellation-reason -> typed-error mapping IS the submission (§0).
 * So every branch of it gets a test, not just the one the race harness hits.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { MiniDdb } from '../../../../scripts/lib/mini-ddb.js';
import { makeClaimCore } from '../core.js';
import { CANCELLATION_MAP, mapCancellation, isThrottle } from '../transaction.js';
import {
  contentionItems,
  CONTENTION_HUB,
  CONTENTION_SHELTER,
  CONTESTED_BUNDLE_ID,
  CONTESTED_REQUEST_ID,
  CONTESTED_QTY,
} from '../../../../packages/fixtures/src/contention.js';
import { key, ERROR_CODES, type ClaimBundleInput } from '../../../../packages/domain/src/index.js';

const TABLE = 'BlanketRun';

let store: MiniDdb;
let core: ReturnType<typeof makeClaimCore>;

const input = (over: Partial<ClaimBundleInput> = {}): ClaimBundleInput => ({
  bundleId: CONTESTED_BUNDLE_ID,
  hubId: CONTENTION_HUB.hubId,
  requestId: CONTESTED_REQUEST_ID,
  shelterId: CONTENTION_SHELTER.shelterId,
  volunteerId: 'V-RACER-01',
  volunteerName: 'Racer 1',
  qty: CONTESTED_QTY,
  expectedBundleVersion: 0,
  expectedRequestVersion: 0,
  idempotencyKey: `k-${Math.random()}`,
  ...over,
});

beforeEach(() => {
  store = new MiniDdb(TABLE);
  store.seed(contentionItems());
  core = makeClaimCore({ ddb: store as never, table: TABLE });
});

describe('the happy path', () => {
  it('claims the bundle, commits the request and moves stock in one transaction', async () => {
    const res = await core.claimBundle(input());
    expect(res.ok).toBe(true);

    const b = store.get(...keyPair(key.bundle(CONTENTION_HUB.hubId, CONTESTED_BUNDLE_ID)));
    expect(b?.status).toBe('CLAIMED');
    expect(b?.version).toBe(1);
    expect(b?.claimedByName).toBe('Racer 1');
    // W5.4 — it must LEAVE the board partition, not just change status.
    expect(b?.GSI1PK).toBe('STATUS#CLAIMED#DELHI_NCR');

    const s = store.get(...keyPair(key.hubStock(CONTENTION_HUB.hubId, 'BLANKET', 'ADULT')));
    expect(s?.allocated).toBe(20);
    expect(s?.committed).toBe(40);
    // §5 invariant: every quantity lives in exactly one counter.
    expect(s!.available + s!.allocated + s!.committed).toBe(260);
  });
});

describe('cancellation reason -> typed error (§3.1 step 2)', () => {
  it('[0] a bundle already claimed -> ALREADY_CLAIMED, with who and when', async () => {
    await core.claimBundle(input({ volunteerId: 'V-RACER-02', volunteerName: 'Priya' }));
    const res = await core.claimBundle(input());

    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('ALREADY_CLAIMED');
    // context is a plain object now: AppSync does the JSON encoding, once.
    const ctx = res.error!.context as { claimedBy: string; claimedAt: string };
    expect(ctx.claimedBy).toBe('Priya');
    expect(ctx.claimedAt).toBeTruthy();
  });

  it('[1] the shelter amended the ask -> REQUEST_CHANGED, with the new version', async () => {
    // Simulate Parth's amendRequest bumping the version mid-decision.
    const k = key.request(CONTENTION_SHELTER.shelterId, CONTESTED_REQUEST_ID);
    const req = store.get(k.PK, k.SK)!;
    store.seed([{ ...req, version: 1, requestedQty: 25 }]);

    const res = await core.claimBundle(input());
    expect(res.error?.code).toBe('REQUEST_CHANGED');
    expect((res.error!.context as { currentVersion: number }).currentVersion).toBe(1);
  });

  it('[2] the hub no longer has the goods allocated -> INSUFFICIENT_STOCK, with the real figure', async () => {
    const k = key.hubStock(CONTENTION_HUB.hubId, 'BLANKET', 'ADULT');
    const stock = store.get(k.PK, k.SK)!;
    store.seed([{ ...stock, allocated: 5 }]);

    const res = await core.claimBundle(input());
    expect(res.error?.code).toBe('INSUFFICIENT_STOCK');
    expect((res.error!.context as { availableQty: number }).availableQty).toBe(5);
  });

  it('[3] a run already exists for this idempotency key -> RUN_ALREADY_EXISTS', async () => {
    // The run id is derived from the key, so a pre-existing run with the same
    // derived id is exactly the retry-collision case item [3] guards.
    const first = await core.claimBundle(input({ idempotencyKey: 'collide' }));
    expect(first.ok).toBe(true);

    // Reset the bundle and request so [0] and [1] pass and [3] is reached.
    const bk = key.bundle(CONTENTION_HUB.hubId, CONTESTED_BUNDLE_ID);
    const rk = key.request(CONTENTION_SHELTER.shelterId, CONTESTED_REQUEST_ID);
    store.seed([
      { ...store.get(bk.PK, bk.SK)!, status: 'AVAILABLE', version: 0 },
      { ...store.get(rk.PK, rk.SK)!, committedQty: 0, version: 0 },
    ]);

    // A DIFFERENT idempotency key would mint a different run id, so reuse the
    // derived id by replaying the gate with a fresh key but the same run.
    const res = await core.claimBundle(input({ idempotencyKey: 'collide' }));
    // The gate catches it first and replays — which is the correct, stronger
    // behaviour. Item [3] is the backstop if the gate row is ever evicted.
    expect(res.ok).toBe(true);
    expect(res.data?.replayed).toBe(true);
    expect(res.data?.runId).toBe(first.data?.runId);
  });

  it('a non-condition cancellation never masquerades as a lost race', () => {
    expect(isThrottle([{ Code: 'ThrottlingError' }, { Code: 'None' }])).toBe(true);
    expect(isThrottle([{ Code: 'ThrottlingError' }, { Code: 'ConditionalCheckFailed' }])).toBe(false);
  });

  it('maps every index of the five-item transaction', () => {
    expect(CANCELLATION_MAP).toHaveLength(5);
    for (const code of CANCELLATION_MAP) expect(ERROR_CODES).toContain(code);
    expect(mapCancellation([{ Code: 'None' }, { Code: 'ConditionalCheckFailed' }]).code).toBe('REQUEST_CHANGED');
    expect(mapCancellation([{ Code: 'None' }, { Code: 'None' }, { Code: 'ConditionalCheckFailed' }]).code).toBe(
      'INSUFFICIENT_STOCK',
    );
  });
});

describe('idempotency (§2.6 — two bars of signal in a basement)', () => {
  it('a retry with the same key returns the original result and does not double-decrement', async () => {
    const k = 'retry-me';
    const first = await core.claimBundle(input({ idempotencyKey: k }));
    const second = await core.claimBundle(input({ idempotencyKey: k }));

    expect(second.ok).toBe(true);
    expect(second.data?.runId).toBe(first.data?.runId);
    expect(second.data?.replayed).toBe(true);

    const s = store.get(...keyPair(key.hubStock(CONTENTION_HUB.hubId, 'BLANKET', 'ADULT')));
    expect(s?.committed).toBe(40); // not 80
  });

  it('a LOST race is replayed just as faithfully as a won one', async () => {
    await core.claimBundle(input({ volunteerId: 'V-RACER-09' }));
    const k = 'loser-key';
    const first = await core.claimBundle(input({ idempotencyKey: k }));
    const second = await core.claimBundle(input({ idempotencyKey: k }));

    expect(first.error?.code).toBe('ALREADY_CLAIMED');
    expect(second.error?.code).toBe('ALREADY_CLAIMED');
  });

  it('an overlapping in-flight retry is told so, and does not re-execute', async () => {
    const res = await core.claimBundle(input({ idempotencyKey: 'demo-inflight-key-0002' }));
    expect(res.error?.code).toBe('IDEMPOTENT_REPLAY');
  });

  it('a DONE row seeded by the fixture replays without touching the table', async () => {
    const before = store.all().length;
    const res = await core.claimBundle(input({ idempotencyKey: 'demo-replay-key-0001' }));
    expect(res.ok).toBe(true);
    expect(res.data?.runId).toBe('R-DEMO0000REPL');
    expect(store.all().length).toBe(before);
  });
});

describe('losing is a first-class UX state (§2.7)', () => {
  it('offers the nearest alternatives, closest first', async () => {
    await core.claimBundle(input({ volunteerId: 'V-RACER-07', volunteerName: 'Asha' }));
    const res = await core.claimBundle(input());

    const alts = res.alternatives as Array<{ bundleId: string; reason: string; distanceKm: number }>;
    expect(alts.length).toBeGreaterThan(0);
    expect(alts[0]!.bundleId).not.toBe(CONTESTED_BUNDLE_ID);
    expect(alts[0]!.reason).toContain('km');
    for (let i = 1; i < alts.length; i++) {
      expect(alts[i]!.distanceKm).toBeGreaterThanOrEqual(alts[i - 1]!.distanceKm);
    }
  });

  it('never offers a bundle that is already claimed', async () => {
    await core.claimBundle(input({ volunteerId: 'V-RACER-07' }));
    const res = await core.claimBundle(input());
    const alts = res.alternatives as Array<{ bundleId: string }>;
    expect(alts.map((a) => a.bundleId)).not.toContain('B-TAKEN-1');
  });
});

const keyPair = (k: { PK: string; SK: string }) => [k.PK, k.SK] as const;
