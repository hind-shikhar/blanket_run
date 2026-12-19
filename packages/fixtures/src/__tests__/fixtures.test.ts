/**
 * packages/fixtures/__tests__/fixtures.test.ts
 *
 * The seed data is not decoration — three scripts assert exact numbers against
 * it, and the claim transaction conditions on fields that must exist as
 * numbers from the very first write. Nothing tested any of that, so a plausible
 * edit to a fixture could break `npm run race` with no failing unit test and a
 * confusing runtime error.
 *
 * The idea for this file is lifted from `feat/hub-console`, which had a
 * fixtures test this branch did not. Its assertions could not be: they are
 * written against that branch's own hub data. These are the same intents,
 * against the data we actually seed.
 */

import { describe, it, expect } from 'vitest';
import { load, SLICES } from '../index.js';
import { HUBS } from '../hubs.js';
import { SHELTERS } from '../shelters.js';
import {
  CONTENTION_HUB,
  CONTESTED_BUNDLE_ID,
  CONTESTED_QTY,
} from '../contention.js';
import { key } from '../../../domain/src/index.js';

type Row = Record<string, unknown>;
const rows = (only?: readonly string[]): Row[] => load(only);
const pk = (r: Row) => String(r['PK']);
const sk = (r: Row) => String(r['SK']);

describe('the loader', () => {
  it('never returns the same PK/SK twice', () => {
    // BatchWriteItem rejects a batch containing one key twice outright, and
    // names neither the key nor the slice. Two people legitimately describe
    // the same hub, so this is a real collision, not a hypothetical.
    const seen = new Map<string, number>();
    for (const r of rows()) {
      const k = `${pk(r)}|${sk(r)}`;
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    const dupes = [...seen.entries()].filter(([, n]) => n > 1);
    expect(dupes).toEqual([]);
  });

  it('lets the contention slice win the rows it shares, because race.ts asserts exact counters', () => {
    // SLICES is ordered so `contention` loads last and the dedupe keeps the
    // last writer. Reorder it and race.ts starts failing on numbers that look
    // arbitrary, a long way from the cause.
    expect(Object.keys(SLICES).at(-1)).toBe('contention');

    const k = key.hubStock(CONTENTION_HUB.hubId, 'BLANKET', 'ADULT');
    const stock = rows().find((r) => pk(r) === k.PK && sk(r) === k.SK);
    expect(stock).toBeDefined();
    expect(stock!['available']).toBe(200);
    expect(stock!['allocated']).toBe(60);
    expect(stock!['committed']).toBe(0);
  });

  it('seeds a bundle that is too big for its need, so the split path is demoable', () => {
    // W2b. Without this, every seeded bundle happens to fit the open need it
    // matches, the board never draws a "Take N" button, and splitBundle looks
    // unused in a demo even though it works. If someone rebalances the seed
    // data, this fails loudly rather than quietly removing a feature.
    const all = rows();
    const bundle = all.find((r) => r['bundleId'] === 'B-6XJ');
    expect(bundle, 'B-6XJ is the seeded split case').toBeDefined();
    expect(bundle!['status']).toBe('AVAILABLE');
    expect(bundle!['totalQty']).toBe(35);

    const need = all.find((r) => r['requestId'] === 'R-KP-0004');
    expect(need, 'R-KP-0004 is the only open sleeping-bag need').toBeDefined();
    const headroom =
      (need!['requestedQty'] as number) -
      (need!['committedQty'] as number) -
      (need!['deliveredQty'] as number);
    expect(headroom).toBeGreaterThan(0);
    expect(bundle!['totalQty'] as number).toBeGreaterThan(headroom);
  });

  it('keeps the sleeping-bag stock row consistent with both its bundles', () => {
    // B-9QF (20) + B-6XJ (35) are both allocated at Noida. If `allocated` does
    // not cover them, the first claim fails its `allocated >= qty` condition.
    const k = key.hubStock('H-NOIDA-62', 'SLEEPING_BAG', 'ADULT');
    const stock = rows().find((r) => pk(r) === k.PK && sk(r) === k.SK);
    expect(stock).toBeDefined();
    expect(stock!['allocated']).toBe(55);
    expect((stock!['available'] as number) + (stock!['allocated'] as number)).toBe(94);
  });

  it('names the slice when asked for one that does not exist', () => {
    expect(() => load(['nope'])).toThrow(/Unknown fixture slice "nope"/);
  });

  it('loads a single slice without dragging in the others', () => {
    const only = rows(['shelters']);
    expect(only.length).toBeGreaterThan(0);
    expect(only.every((r) => pk(r).startsWith('SHELTER#'))).toBe(true);
  });
});

describe('what the claim transaction conditions on', () => {
  it('every stock row carries all three counters as numbers', () => {
    // `ADD` on an absent attribute starts at 0, but `#allocated >= :qty`
    // against an ABSENT attribute does not evaluate false — it fails the whole
    // claim in a way that reads like a lost race. They must exist from the
    // first write.
    const stock = rows().filter((r) => sk(r).startsWith('STOCK#'));
    expect(stock.length).toBeGreaterThan(0);
    for (const s of stock) {
      for (const f of ['available', 'allocated', 'committed'] as const) {
        expect(typeof s[f], `${pk(s)}/${sk(s)} missing ${f}`).toBe('number');
        expect(s[f] as number).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('every request carries committedQty and deliveredQty as numbers', () => {
    const reqs = rows().filter((r) => sk(r).startsWith('REQ#'));
    expect(reqs.length).toBeGreaterThan(0);
    for (const r of reqs) {
      expect(typeof r['committedQty'], `${sk(r)} missing committedQty`).toBe('number');
      expect(typeof r['deliveredQty'], `${sk(r)} missing deliveredQty`).toBe('number');
      expect(typeof r['requestedQty']).toBe('number');
      expect(typeof r['version']).toBe('number');
    }
  });

  it("every bundle's totalQty equals the sum of its own line items", () => {
    // The claim now derives the quantity from the bundle's items and refuses a
    // caller whose number disagrees. A fixture whose totalQty lies would put a
    // bundle on the board that can never be claimed — the board sends
    // totalQty, the server sums the items, and they never match.
    const bundles = rows().filter((r) => sk(r).startsWith('BUNDLE#'));
    expect(bundles.length).toBeGreaterThan(0);
    for (const b of bundles) {
      const items = (b['items'] ?? []) as Array<{ qty: number }>;
      const sum = items.reduce((s, i) => s + i.qty, 0);
      expect(sum, `${sk(b)} totalQty disagrees with its items`).toBe(b['totalQty']);
    }
  });

  it('the contested bundle is exactly what race.ts expects to fight over', () => {
    const k = key.bundle(CONTENTION_HUB.hubId, CONTESTED_BUNDLE_ID);
    const b = rows().find((r) => pk(r) === k.PK && sk(r) === k.SK);
    expect(b).toBeDefined();
    expect(b!['status']).toBe('AVAILABLE');
    expect(b!['version']).toBe(0);
    expect(b!['totalQty']).toBe(CONTESTED_QTY);
  });
});

describe('what the board reads', () => {
  it('every hub and shelter is projected into GSI1, or it is invisible', () => {
    // The hub picker and the shelter list are queries on ORG#<kind>#<city>.
    // A directory row without GSI1PK is simply not in the index, and the
    // console renders an empty dropdown with nothing to explain it.
    // Volunteers are META rows too, but nothing lists volunteers by city —
    // only hubs and shelters are read out of the ORG# partition.
    const directory = rows().filter(
      (x) => sk(x) === 'META' && (pk(x).startsWith('HUB#') || pk(x).startsWith('SHELTER#')),
    );
    expect(directory.length).toBeGreaterThan(0);
    for (const r of directory) {
      expect(typeof r['GSI1PK'], `${pk(r)} is not in GSI1`).toBe('string');
      expect(String(r['GSI1PK'])).toMatch(/^ORG#(HUB|SHELTER)#/);
    }
  });

  it('every AVAILABLE bundle sits in the board partition for its city', () => {
    for (const b of rows().filter((r) => sk(r).startsWith('BUNDLE#'))) {
      if (b['status'] !== 'AVAILABLE') continue;
      expect(b['GSI1PK'], `${sk(b)} is AVAILABLE but off the board`)
        .toBe(`STATUS#AVAILABLE#${String(b['city'])}`);
    }
  });

  it('keeps every hub and shelter in one city, since the board is partitioned by it', () => {
    // Asserted on the LOADED rows, not the raw consts: `city` is stamped on at
    // load time, and the seeded row is what a query actually sees.
    const directory = rows().filter(
      (x) => sk(x) === 'META' && (pk(x).startsWith('HUB#') || pk(x).startsWith('SHELTER#')),
    );
    for (const r of directory) expect(r['city'], pk(r)).toBe('DELHI_NCR');
    expect(HUBS.length).toBeGreaterThanOrEqual(3);
    expect(SHELTERS.length).toBeGreaterThanOrEqual(3);
  });

  it('every hub and shelter has the coordinates the distance ranking needs', () => {
    // findAlternatives sorts by haversine. A missing lat/lng silently becomes
    // 0,0 — the Gulf of Guinea — and the "closest alternative" is then the one
    // with the worst data rather than the nearest hub.
    for (const o of [...HUBS, ...SHELTERS]) {
      expect(typeof o.lat).toBe('number');
      expect(typeof o.lng).toBe('number');
      expect(Math.abs(o.lat)).toBeGreaterThan(1);
      expect(Math.abs(o.lng)).toBeGreaterThan(1);
    }
  });
});

describe('the ledger slice', () => {
  it('is deterministic, so re-seeding upserts instead of duplicating the feed', () => {
    // The ledger sort key embeds `at`. Derive it from Date.now() and every
    // seed writes a new key for the same event, silently doubling the activity
    // feed — which is exactly what happened.
    const a = rows(['ledger']).map((r) => `${pk(r)}|${sk(r)}`);
    const b = rows(['ledger']).map((r) => `${pk(r)}|${sk(r)}`);
    expect(a).toEqual(b);
  });

  it('gives every event an id and a timestamp that agree with its key', () => {
    for (const e of rows(['ledger'])) {
      expect(typeof e['eventId']).toBe('string');
      expect(typeof e['at']).toBe('string');
      expect(sk(e)).toBe(`${String(e['at'])}#${String(e['eventId'])}`);
      expect(new Date(String(e['at'])).getTime()).toBeLessThanOrEqual(Date.now());
    }
  });
});
