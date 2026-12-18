/**
 * packages/fixtures/contention.ts — Shikhar's fixture slice (§9 item 6).
 *
 * STATE-COMPLETE (§8 decoupler 2): bundles already AVAILABLE and already
 * CLAIMED, plus IDEM# replay rows. This is what lets claimBundle be raced on
 * Day 1, before createBundle or createRequest exist.
 *
 * The slice is self-contained on purpose: it carries the minimum HUB#, STOCK#,
 * SHELTER#, REQ# and VOL# counterparts the claim transaction touches, so it
 * never waits on Kinjal's or Parth's slices. Their slices are the realistic
 * ones; this one is the one the race harness needs.
 */

import { key, gsi1, type LineItem } from '@blanket-run/domain';

export const CITY = 'DELHI_NCR';
const NOW = '2026-12-18T09:00:00.000Z';

export const CONTENTION_HUB = {
  hubId: 'H-DWARKA-12',
  name: 'Dwarka Sector 12 Hub',
  city: CITY,
  lat: 28.5921,
  lng: 77.0460,
};

export const CONTENTION_SHELTER = {
  shelterId: 'S-NIZAMUDDIN',
  name: 'Nizamuddin Night Shelter',
  city: CITY,
  lat: 28.5897,
  lng: 77.2436,
};

/** Ten volunteers, so race.ts can fire ten genuinely different claimants. */
export const RACERS = Array.from({ length: 10 }, (_, i) => ({
  volunteerId: `V-RACER-${String(i + 1).padStart(2, '0')}`,
  name: `Racer ${i + 1}`,
}));

const items = (qty: number): LineItem[] => [{ category: 'BLANKET', size: 'ADULT', qty }];

/** The one bundle ten volunteers fight over. Exactly one must win. */
export const CONTESTED_BUNDLE_ID = 'B-CONTEST-1';
export const CONTESTED_REQUEST_ID = 'REQ-CONTEST-1';
export const CONTESTED_QTY = 40;

type Item = Record<string, unknown>;

export function contentionItems(): Item[] {
  const h = CONTENTION_HUB;
  const s = CONTENTION_SHELTER;

  const rows: Item[] = [
    // ── Hub + shelter directory rows (GSI1 ORG# partitions, §5) ──────────
    { ...key.hub(h.hubId), ...gsi1.org('HUB', CITY, h.name), ...h, address: 'Sector 12, Dwarka' },
    { ...key.shelter(s.shelterId), ...gsi1.org('SHELTER', CITY, s.name), ...s, address: 'Nizamuddin East', beds: 120 },

    // ── Stock. §5 invariant: available + allocated + committed + delivered
    //    == sum of intake events. 260 came in; 200 loose, 60 inside bundles.
    {
      ...key.hubStock(h.hubId, 'BLANKET', 'ADULT'),
      hubId: h.hubId,
      category: 'BLANKET',
      size: 'ADULT',
      available: 200,
      allocated: 60,
      committed: 0,
      version: 0,
    },
    {
      ...key.hubStock(h.hubId, 'JACKET', 'ADULT'),
      hubId: h.hubId,
      category: 'JACKET',
      size: 'ADULT',
      available: 18,
      allocated: 0,
      committed: 0,
      version: 0,
    },

    // ── The contested request. committedQty and deliveredQty MUST exist as
    //    numbers from the first write: claimBundle conditions on committedQty.
    {
      ...key.request(s.shelterId, CONTESTED_REQUEST_ID),
      ...gsi1.request('OPEN', CITY, 'CRITICAL', '2026-12-19T18:00:00.000Z'),
      requestId: CONTESTED_REQUEST_ID,
      shelterId: s.shelterId,
      city: CITY,
      items: items(CONTESTED_QTY),
      requestedQty: CONTESTED_QTY,
      committedQty: 0,
      deliveredQty: 0,
      priority: 'CRITICAL',
      status: 'OPEN',
      version: 0,
      neededBy: '2026-12-19T18:00:00.000Z',
      createdAt: NOW,
      updatedAt: NOW,
    },

    // ── The contested bundle: AVAILABLE, version 0. ──────────────────────
    {
      ...key.bundle(h.hubId, CONTESTED_BUNDLE_ID),
      ...gsi1.bundle('AVAILABLE', CITY, 'BLANKET', NOW),
      bundleId: CONTESTED_BUNDLE_ID,
      hubId: h.hubId,
      city: CITY,
      code: 'B-4F2',
      items: items(CONTESTED_QTY),
      totalQty: CONTESTED_QTY,
      status: 'AVAILABLE',
      version: 0,
      createdAt: NOW,
      updatedAt: NOW,
    },

    // ── A second AVAILABLE bundle, so the LOSER has an alternative to be
    //    offered (§2.7 — losing a race is a first-class UX state).
    {
      ...key.bundle(h.hubId, 'B-ALT-1'),
      ...gsi1.bundle('AVAILABLE', CITY, 'BLANKET', NOW),
      bundleId: 'B-ALT-1',
      hubId: h.hubId,
      city: CITY,
      code: 'B-9K7',
      items: items(20),
      totalQty: 20,
      status: 'AVAILABLE',
      version: 0,
      createdAt: NOW,
      updatedAt: NOW,
    },

    // ── A bundle that is ALREADY CLAIMED, so the lost-claim recovery UI has
    //    something real to render without a race having happened.
    {
      ...key.bundle(h.hubId, 'B-TAKEN-1'),
      GSI1PK: gsi1.statusPk('CLAIMED', CITY),
      GSI1SK: `BLANKET#${NOW}`,
      bundleId: 'B-TAKEN-1',
      hubId: h.hubId,
      city: CITY,
      code: 'B-2A8',
      items: items(25),
      totalQty: 25,
      status: 'CLAIMED',
      version: 1,
      createdAt: NOW,
      updatedAt: NOW,
      claimedBy: 'V-PRIYA',
      claimedByName: 'Priya',
      claimedAt: '2026-12-18T08:59:57.000Z',
    },

    // ── An IDEM# row already in DONE, so an idempotent replay can be
    //    demonstrated without first making a successful claim.
    {
      ...key.idempotency('demo-replay-key-0001'),
      state: 'DONE',
      startedAt: NOW,
      finishedAt: NOW,
      ttl: Math.floor(new Date(NOW).getTime() / 1000) + 86400,
      response: {
        ok: true,
        data: {
          runId: 'R-DEMO0000REPL',
          bundleId: 'B-TAKEN-1',
          requestId: CONTESTED_REQUEST_ID,
          claimedAt: NOW,
          replayed: false,
        },
      },
    },

    // ── An IDEM# row still IN_PROGRESS, the overlapping-retry case. ───────
    {
      ...key.idempotency('demo-inflight-key-0002'),
      state: 'IN_PROGRESS',
      startedAt: NOW,
      ttl: Math.floor(new Date(NOW).getTime() / 1000) + 86400,
    },
  ];

  for (const r of RACERS) {
    rows.push({ ...key.volunteer(r.volunteerId), ...r, active: true, vehicle: 'HATCHBACK', capacityUnits: 60 });
  }

  return rows;
}
