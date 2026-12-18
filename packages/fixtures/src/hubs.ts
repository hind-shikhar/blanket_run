/**
 * packages/fixtures/src/hubs.ts — Delhi hub, stock, and bundle seed data.
 *
 * STATE-COMPLETE (§8 decoupler 2): includes loose stock, skewed inventory on
 * H-ROHINI-7 (310 blankets vs 4 jackets), and bundles in AVAILABLE, CLAIMED,
 * and DELIVERED states. Uses `key.*` and `gsi1.*` builders from @blanket-run/domain.
 *
 * Note: `contention.ts` already seeds `H-DWARKA-12`, so this slice seeds the
 * remaining Delhi hubs (`H-CONNAUGHT`, `H-LAJPAT-2`, `H-SAKET`, `H-ROHINI-7`)
 * with zero key overlap when all slices load together.
 */
import {
  gsi1,
  key,
  type Bundle,
  type Hub,
  type HubStock,
} from '@blanket-run/domain';
import { CITY } from './contention.js';

export const HUBS: Hub[] = [
  {
    hubId: 'H-CONNAUGHT',
    name: 'Connaught Place Hub',
    city: CITY,
    address: 'Block B, Inner Circle, New Delhi',
    lat: 28.6315,
    lng: 77.2167,
    hours: '08:00–22:00',
    contact: '+91-98000-00001',
    capacity: 500,
  },
  {
    hubId: 'H-LAJPAT-2',
    name: 'Lajpat Nagar II Hub',
    city: CITY,
    address: 'Central Market, Lajpat Nagar II, New Delhi',
    lat: 28.5677,
    lng: 77.2433,
    hours: '09:00–21:00',
    contact: '+91-98000-00002',
    capacity: 350,
  },
  {
    hubId: 'H-SAKET',
    name: 'Saket District Hub',
    city: CITY,
    address: 'District Centre, Saket, New Delhi',
    lat: 28.5245,
    lng: 77.2066,
    hours: '08:30–21:30',
    contact: '+91-98000-00003',
    capacity: 400,
  },
  {
    hubId: 'H-ROHINI-7',
    name: 'Rohini Sector 7 Hub',
    city: CITY,
    address: 'Sector 7, Rohini, New Delhi',
    lat: 28.7041,
    lng: 77.1025,
    hours: '09:00–20:30',
    contact: '+91-98000-00004',
    capacity: 450,
  },
];

export const HUB_STOCK: HubStock[] = [
  { hubId: 'H-CONNAUGHT', category: 'BLANKET', size: 'ADULT', available: 60, allocated: 40, committed: 0, version: 2 },
  { hubId: 'H-CONNAUGHT', category: 'JACKET', size: 'CHILD', available: 25, allocated: 10, committed: 0, version: 2 },
  { hubId: 'H-LAJPAT-2', category: 'BLANKET', size: 'ADULT', available: 45, allocated: 30, committed: 25, version: 4 },
  { hubId: 'H-LAJPAT-2', category: 'SLEEPING_BAG', size: 'ADULT', available: 20, allocated: 15, committed: 0, version: 2 },
  { hubId: 'H-SAKET', category: 'JACKET', size: 'ADULT', available: 35, allocated: 20, committed: 0, version: 4 },
  { hubId: 'H-SAKET', category: 'WARM_WEAR', size: 'INFANT', available: 30, allocated: 0, committed: 0, version: 1 },
  // Skewed stock on H-ROHINI-7 exercises low-stock / over-stock board warnings (310 blankets vs 4 jackets)
  { hubId: 'H-ROHINI-7', category: 'BLANKET', size: 'ADULT', available: 310, allocated: 30, committed: 0, version: 2 },
  { hubId: 'H-ROHINI-7', category: 'JACKET', size: 'ADULT', available: 4, allocated: 0, committed: 0, version: 1 },
];

export const HUB_BUNDLES: Bundle[] = [
  {
    bundleId: 'b-4f3',
    code: 'B-4F3',
    hubId: 'H-CONNAUGHT',
    city: CITY,
    items: [
      { category: 'BLANKET', size: 'ADULT', qty: 40 },
      { category: 'JACKET', size: 'CHILD', qty: 10 },
    ],
    totalQty: 50,
    status: 'AVAILABLE',
    version: 0,
    createdAt: '2026-12-17T16:00:00.000Z',
    updatedAt: '2026-12-17T16:00:00.000Z',
  },
  {
    bundleId: 'b-7a9',
    code: 'B-7A9',
    hubId: 'H-LAJPAT-2',
    city: CITY,
    items: [{ category: 'BLANKET', size: 'ADULT', qty: 30 }],
    totalQty: 30,
    status: 'AVAILABLE',
    version: 0,
    createdAt: '2026-12-17T16:15:00.000Z',
    updatedAt: '2026-12-17T16:15:00.000Z',
  },
  {
    bundleId: 'b-2c1',
    code: 'B-2C1',
    hubId: 'H-LAJPAT-2',
    city: CITY,
    items: [{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 15 }],
    totalQty: 15,
    status: 'AVAILABLE',
    version: 0,
    createdAt: '2026-12-17T16:30:00.000Z',
    updatedAt: '2026-12-17T16:30:00.000Z',
  },
  {
    bundleId: 'b-9d4',
    code: 'B-9D4',
    hubId: 'H-SAKET',
    city: CITY,
    items: [{ category: 'JACKET', size: 'ADULT', qty: 20 }],
    totalQty: 20,
    status: 'AVAILABLE',
    version: 0,
    createdAt: '2026-12-17T17:00:00.000Z',
    updatedAt: '2026-12-17T17:00:00.000Z',
  },
  {
    bundleId: 'b-8m2',
    code: 'B-8M2',
    hubId: 'H-ROHINI-7',
    city: CITY,
    items: [{ category: 'BLANKET', size: 'ADULT', qty: 30 }],
    totalQty: 30,
    status: 'AVAILABLE',
    version: 0,
    createdAt: '2026-12-17T17:05:00.000Z',
    updatedAt: '2026-12-17T17:05:00.000Z',
  },
  {
    bundleId: 'b-5e8',
    code: 'B-5E8',
    hubId: 'H-LAJPAT-2',
    city: CITY,
    items: [{ category: 'BLANKET', size: 'ADULT', qty: 25 }],
    totalQty: 25,
    status: 'CLAIMED',
    version: 1,
    claimedBy: 'V-KABIR',
    claimedByName: 'Kabir Singh',
    claimedAt: '2026-12-17T17:25:00.000Z',
    createdAt: '2026-12-17T16:20:00.000Z',
    updatedAt: '2026-12-17T17:25:00.000Z',
  },
  {
    bundleId: 'b-1k3',
    code: 'B-1K3',
    hubId: 'H-SAKET',
    city: CITY,
    items: [{ category: 'JACKET', size: 'ADULT', qty: 20 }],
    totalQty: 20,
    status: 'DELIVERED',
    version: 2,
    claimedBy: 'V-PRIYA',
    claimedByName: 'Priya Patel',
    claimedAt: '2026-12-17T15:30:00.000Z',
    createdAt: '2026-12-17T14:45:00.000Z',
    updatedAt: '2026-12-17T16:50:00.000Z',
  },
];

export function hubsItems(): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];

  for (const hub of HUBS) {
    rows.push({
      ...key.hub(hub.hubId),
      ...gsi1.org('HUB', hub.city, hub.name),
      ...hub,
    });
  }

  for (const stock of HUB_STOCK) {
    rows.push({
      ...key.hubStock(stock.hubId, stock.category, stock.size),
      ...stock,
    });
  }

  for (const bundle of HUB_BUNDLES) {
    const primaryCategory = bundle.items[0]?.category ?? 'BLANKET';
    rows.push({
      ...key.bundle(bundle.hubId, bundle.bundleId),
      ...gsi1.bundle(bundle.status, bundle.city, primaryCategory, bundle.updatedAt),
      ...bundle,
    });
  }

  return rows;
}
