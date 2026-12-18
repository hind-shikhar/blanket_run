/**
 * packages/fixtures/shelters.ts — OWNER: Parth.
 * Slice: shelters, requests in OPEN / PARTIAL / AMENDED.
 *
 * Written by Shikhar on 18 Dec; Parth owns it from here.
 *
 * STATE-COMPLETE (§8). An AMENDED request with its diff already stored is the
 * only way Aaryaa can build the Amendment Card without waiting for Parth's
 * Lambda, and a PARTIAL request with committedQty > 0 is the only way to prove
 * amendRequest refuses to cut an order below what is already in a van.
 */

import { key, gsi1, diffItems, describeDiff, type Category, type Size } from '@blanket-run/domain';

export const CITY = 'DELHI_NCR';

export const SHELTERS = [
  {
    shelterId: 'S-NIZAMUDDIN',
    name: 'Nizamuddin Basti Night Shelter',
    address: 'Nizamuddin West, New Delhi 110013',
    lat: 28.5918, lng: 77.2432, contact: '+91 98111 40023', beds: 180,
  },
  {
    shelterId: 'S-YAMUNA-PUSHTA',
    name: 'Yamuna Pushta Rain Basera',
    address: 'Yamuna Pushta, near ISBT Kashmere Gate, Delhi 110006',
    lat: 28.6670, lng: 77.2290, contact: '+91 98111 77302', beds: 250,
  },
  {
    shelterId: 'S-SARAI-KALE',
    name: 'Sarai Kale Khan Shelter',
    address: 'Sarai Kale Khan, New Delhi 110013',
    lat: 28.5885, lng: 77.2585, contact: '+91 98111 65590', beds: 120,
  },
  {
    shelterId: 'S-MAYUR-VIHAR',
    name: 'Mayur Vihar Phase 1 Women & Children Shelter',
    address: 'Mayur Vihar Phase 1, Delhi 110091',
    lat: 28.6050, lng: 77.2910, contact: '+91 98111 21876', beds: 90,
  },
  {
    shelterId: 'S-SEELAMPUR',
    name: 'Seelampur Community Shelter',
    address: 'Seelampur, North East Delhi 110053',
    lat: 28.6700, lng: 77.2680, contact: '+91 98111 93044', beds: 140,
  },
  {
    shelterId: 'S-KAPASHERA',
    name: 'Kapashera Border Workers Shelter',
    address: 'Kapashera, South West Delhi 110037',
    lat: 28.5200, lng: 77.0620, contact: '+91 98111 58127', beds: 200,
  },
] as const;

const PRIORITY_SORT: Record<string, string> = {
  CRITICAL: '1-CRITICAL', HIGH: '2-HIGH', NORMAL: '3-NORMAL',
};

type Line = { category: Category; size: Size; qty: number };

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const hoursAhead = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

export function sheltersItems(): Array<Record<string, unknown>> {
  const items: Array<Record<string, unknown>> = [];

  for (const s of SHELTERS) {
    items.push({
      ...key.shelter(s.shelterId),
      ...gsi1.org('SHELTER', CITY, s.name),
      ...s,
      city: CITY,
      kind: 'SHELTER',
    });
  }

  const req = (p: {
    shelterId: string; requestId: string; items: Line[]; priority: 'CRITICAL' | 'HIGH' | 'NORMAL';
    status: 'OPEN' | 'PARTIAL' | 'AMENDED'; committedQty?: number; deliveredQty?: number;
    version?: number; dueInHours: number; ageHours: number; before?: Line[];
  }) => {
    const requestedQty = p.items.reduce((s, i) => s + i.qty, 0);
    const neededBy = hoursAhead(p.dueInHours);
    const diff = p.before ? diffItems(p.before, p.items) : undefined;
    items.push({
      ...key.request(p.shelterId, p.requestId),
      // AMENDED and PARTIAL both stay on the OPEN board partition — the need is
      // still live, and a volunteer must still be able to find it (§5).
      ...gsi1.request('OPEN', CITY, PRIORITY_SORT[p.priority]!, neededBy),
      requestId: p.requestId,
      shelterId: p.shelterId,
      city: CITY,
      items: p.items,
      requestedQty,
      committedQty: p.committedQty ?? 0,
      deliveredQty: p.deliveredQty ?? 0,
      priority: p.priority,
      status: p.status,
      version: p.version ?? 0,
      neededBy,
      createdAt: hoursAgo(p.ageHours),
      updatedAt: hoursAgo(p.ageHours),
      ...(diff
        ? {
            amendmentDiff: diff,
            amendmentSummary: describeDiff(diff),
            amendmentMaterial: true,
            amendedAt: hoursAgo(0.3),
          }
        : {}),
    });
  };

  // OPEN, untouched — the ordinary case.
  req({
    shelterId: 'S-YAMUNA-PUSHTA', requestId: 'R-YP-0001', priority: 'CRITICAL', status: 'OPEN',
    items: [{ category: 'BLANKET', size: 'ADULT', qty: 80 }],
    dueInHours: 6, ageHours: 4,
  });
  req({
    shelterId: 'S-SARAI-KALE', requestId: 'R-SK-0002', priority: 'HIGH', status: 'OPEN',
    items: [
      { category: 'JACKET', size: 'ADULT', qty: 25 },
      { category: 'WARM_WEAR', size: 'ADULT', qty: 40 },
    ],
    dueInHours: 18, ageHours: 7,
  });
  req({
    shelterId: 'S-MAYUR-VIHAR', requestId: 'R-MV-0003', priority: 'CRITICAL', status: 'OPEN',
    items: [
      { category: 'BLANKET', size: 'INFANT', qty: 12 },
      { category: 'WARM_WEAR', size: 'CHILD', qty: 30 },
    ],
    dueInHours: 4, ageHours: 2,
  });
  req({
    shelterId: 'S-KAPASHERA', requestId: 'R-KP-0004', priority: 'NORMAL', status: 'OPEN',
    items: [{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 20 }],
    dueInHours: 40, ageHours: 11,
  });

  // PARTIAL with 30 already in a van. amendRequest must refuse to cut below 30.
  req({
    shelterId: 'S-SEELAMPUR', requestId: 'R-SL-0005', priority: 'HIGH', status: 'PARTIAL',
    items: [{ category: 'BLANKET', size: 'ADULT', qty: 50 }],
    committedQty: 30, deliveredQty: 0, version: 1,
    dueInHours: 9, ageHours: 6,
  });

  // AMENDED mid-route — the §3.3 case, diff already computed, card renderable.
  req({
    shelterId: 'S-NIZAMUDDIN', requestId: 'R-NZ-0006', priority: 'CRITICAL', status: 'AMENDED',
    before: [{ category: 'BLANKET', size: 'ADULT', qty: 40 }],
    items: [
      { category: 'BLANKET', size: 'ADULT', qty: 25 },
      { category: 'JACKET', size: 'ADULT', qty: 15 },
    ],
    // V-IMRAN's IN_PROGRESS run in the volunteers slice is carrying these 40.
    // AMENDED is only reachable when something IS committed (see amendRequest),
    // so a fixture with committedQty 0 would be a state the code cannot produce.
    committedQty: 40, version: 1,
    dueInHours: 5, ageHours: 3,
  });

  return items;
}
