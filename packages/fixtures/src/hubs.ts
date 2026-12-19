/**
 * packages/fixtures/hubs.ts — OWNER: Kinjal.
 * Slice: hubs, stock rows, bundle contents.
 *
 * Written by Shikhar on 18 Dec so the golden path had somewhere to happen;
 * Kinjal owns the realism from here.
 *
 * STATE-COMPLETE (§8 decoupler 2). Not an empty warehouse: stock is already
 * lopsided the way a real donation drive goes — far too many adult blankets,
 * almost no infant anything, and jackets short at the hub that needs them most.
 * That imbalance is what Kinjal's low-stock / over-stock warnings exist to
 * surface ("you have 310 blankets and 4 jackets — ask donors for jackets"), and
 * it cannot be demonstrated against a tidy fixture.
 */

import { key, gsi1, type Category, type Size } from '@blanket-run/domain';

export const CITY = 'DELHI_NCR';

/** Real coordinates — the distance labels in the UI should be truthful. */
export const HUBS = [
  {
    hubId: 'H-DWARKA-12',
    name: 'Dwarka Sector 12 Community Centre',
    address: 'Sector 12, Dwarka, New Delhi 110078',
    lat: 28.5921, lng: 77.0460,
    hours: '07:00–21:00', contact: '+91 98100 22114', capacity: 1200,
  },
  {
    hubId: 'H-OKHLA-3',
    name: 'Okhla Phase 3 Relief Depot',
    address: 'Okhla Industrial Area Phase 3, New Delhi 110020',
    lat: 28.5355, lng: 77.2730,
    hours: '06:00–22:00', contact: '+91 98100 55217', capacity: 2000,
  },
  {
    hubId: 'H-ROHINI-7',
    name: 'Rohini Sector 7 School Hall',
    address: 'Sector 7, Rohini, New Delhi 110085',
    lat: 28.7041, lng: 77.1025,
    hours: '08:00–20:00', contact: '+91 98100 71903', capacity: 800,
  },
  {
    hubId: 'H-NOIDA-62',
    name: 'Noida Sector 62 Gurudwara Langar Hall',
    address: 'Sector 62, Noida, Uttar Pradesh 201309',
    lat: 28.6274, lng: 77.3716,
    hours: '05:30–23:00', contact: '+91 98100 34488', capacity: 1500,
  },
] as const;

/**
 * [hubId, category, size, available, allocated, committed]
 * `allocated` is non-zero wherever a bundle below holds goods, because
 * allocated is BY DEFINITION the sum of that hub's AVAILABLE bundles (§5).
 * Seeding them inconsistently would make the §5 invariant fail on a clean
 * table and send someone hunting a bug that is only in the fixture.
 */
const STOCK: Array<[string, Category, Size, number, number, number]> = [
  // Dwarka — drowning in adult blankets, four jackets to its name.
  ['H-DWARKA-12', 'BLANKET', 'ADULT', 310, 60, 0],
  ['H-DWARKA-12', 'BLANKET', 'CHILD', 64, 0, 0],
  ['H-DWARKA-12', 'BLANKET', 'INFANT', 6, 0, 0],
  ['H-DWARKA-12', 'JACKET', 'ADULT', 4, 0, 0],
  ['H-DWARKA-12', 'WARM_WEAR', 'ADULT', 88, 0, 0],

  // Okhla — the best-stocked depot, and the one with goods already in transit.
  ['H-OKHLA-3', 'BLANKET', 'ADULT', 180, 40, 30],
  ['H-OKHLA-3', 'JACKET', 'ADULT', 95, 25, 0],
  ['H-OKHLA-3', 'JACKET', 'CHILD', 48, 0, 0],
  ['H-OKHLA-3', 'SLEEPING_BAG', 'ADULT', 36, 0, 0],
  // 12 committed = B-3QP, claimed by Tenzin and not yet collected.
  ['H-OKHLA-3', 'WARM_WEAR', 'CHILD', 108, 0, 12],

  // Rohini — small, and nearly out of the one thing it is asked for.
  ['H-ROHINI-7', 'BLANKET', 'ADULT', 22, 0, 0],
  ['H-ROHINI-7', 'JACKET', 'CHILD', 7, 0, 0],
  ['H-ROHINI-7', 'WARM_WEAR', 'ADULT', 40, 0, 0],

  // Noida — a langar hall, so warm wear and sleeping bags, few blankets.
  // 55 allocated = B-9QF (20) + B-6XJ (35). B-6XJ is deliberately bigger
  // than the only need that wants sleeping bags, so the board has a real
  // case for splitBundle (W2b) without anyone having to set one up.
  ['H-NOIDA-62', 'SLEEPING_BAG', 'ADULT', 39, 55, 0],
  ['H-NOIDA-62', 'WARM_WEAR', 'ADULT', 210, 0, 0],
  ['H-NOIDA-62', 'WARM_WEAR', 'CHILD', 95, 0, 0],
  ['H-NOIDA-62', 'BLANKET', 'ADULT', 18, 0, 0],
  ['H-NOIDA-62', 'JACKET', 'INFANT', 2, 0, 0],
];

/**
 * Bundles across every status a board can show. B-CONTEST-1 and friends live in
 * the contention slice — these are the ones the hub and board screens render.
 */
const BUNDLES: Array<{
  hubId: string; bundleId: string; status: 'AVAILABLE' | 'CLAIMED' | 'DELIVERED';
  items: Array<{ category: Category; size: Size; qty: number }>;
  claimedBy?: string; claimedByName?: string; ageHours: number;
}> = [
  {
    hubId: 'H-DWARKA-12', bundleId: 'B-7K4', status: 'AVAILABLE', ageHours: 9,
    items: [{ category: 'BLANKET', size: 'ADULT', qty: 60 }],
  },
  {
    hubId: 'H-OKHLA-3', bundleId: 'B-2M9', status: 'AVAILABLE', ageHours: 3,
    items: [
      { category: 'BLANKET', size: 'ADULT', qty: 40 },
      { category: 'JACKET', size: 'ADULT', qty: 25 },
    ],
  },
  {
    hubId: 'H-NOIDA-62', bundleId: 'B-9QF', status: 'AVAILABLE', ageHours: 26,
    items: [{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 20 }],
  },
  {
    // Too big for the only open sleeping-bag need (R-KP-0004 asks for 20), so
    // the volunteer board offers "Take 20" rather than a dead Claim button.
    // This is the seeded case for W2b; without it, every seeded bundle happens
    // to fit and the split path never shows itself in a demo.
    hubId: 'H-NOIDA-62', bundleId: 'B-6XJ', status: 'AVAILABLE', ageHours: 5,
    items: [{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 35 }],
  },
  {
    hubId: 'H-OKHLA-3', bundleId: 'B-5TD', status: 'CLAIMED', ageHours: 1,
    items: [{ category: 'BLANKET', size: 'ADULT', qty: 30 }],
    claimedBy: 'V-ANANYA', claimedByName: 'Ananya Rao',
  },
  {
    // Claimed but NOT yet collected — the pair to R-RUN0000D4 in the volunteer
    // slice. From the hub's side this bundle is spoken for and still on the
    // floor, which is the distinction startRun (W7) exists to record.
    hubId: 'H-OKHLA-3', bundleId: 'B-3QP', status: 'CLAIMED', ageHours: 0.2,
    items: [{ category: 'WARM_WEAR', size: 'CHILD', qty: 12 }],
    claimedBy: 'V-TENZIN', claimedByName: 'Tenzin Dorjee',
  },
];

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

export function hubsItems(): Array<Record<string, unknown>> {
  const items: Array<Record<string, unknown>> = [];

  for (const h of HUBS) {
    items.push({
      ...key.hub(h.hubId),
      ...gsi1.org('HUB', CITY, h.name),
      ...h,
      city: CITY,
      kind: 'HUB',
    });
  }

  for (const [hubId, category, size, available, allocated, committed] of STOCK) {
    items.push({
      ...key.hubStock(hubId, category, size),
      hubId, category, size,
      available, allocated, committed,
      recycle: 0,
      version: 0,
      updatedAt: hoursAgo(2),
    });
  }

  for (const b of BUNDLES) {
    const at = hoursAgo(b.ageHours);
    const first = b.items[0]!;
    items.push({
      ...key.bundle(b.hubId, b.bundleId),
      ...gsi1.bundle(b.status, CITY, first.category, at),
      bundleId: b.bundleId,
      hubId: b.hubId,
      city: CITY,
      items: b.items,
      totalQty: b.items.reduce((s, i) => s + i.qty, 0),
      status: b.status,
      version: b.status === 'AVAILABLE' ? 0 : 1,
      createdAt: at,
      updatedAt: at,
      ...(b.claimedBy ? { claimedBy: b.claimedBy, claimedByName: b.claimedByName, claimedAt: at } : {}),
    });
  }

  return items;
}
