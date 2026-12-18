/**
 * apps/web/src/routes/hub/hubClient.ts — Hub data & mutations client.
 *
 * Dual-mode:
 *  - Live mode (BACKEND_READY): queries & mutates AppSync GraphQL.
 *  - Fixture mode (!BACKEND_READY): runs against an in-memory store seeded from
 *    packages/fixtures/src/{hubs,ledger,contention}.ts so all hub workflows
 *    (intake, stock board, bundle builder, activity feed, midway return) work
 *    offline with identical stock invariants.
 */

import { generateClient } from 'aws-amplify/data';
import {
  sku as makeSku,
  type Bundle,
  type Category,
  type Condition,
  type ErrorCode,
  type Hub,
  type HubStock,
  type LedgerEvent,
  type LineItem,
  type Size,
} from '@blanket-run/domain';
import { BACKEND_READY } from '../../session.js';
import { HUBS, HUB_BUNDLES, HUB_STOCK } from '../../../../../packages/fixtures/src/hubs.js';
import { LEDGER_EVENTS } from '../../../../../packages/fixtures/src/ledger.js';
import { CITY, CONTENTION_HUB } from '../../../../../packages/fixtures/src/contention.js';

export interface IncomingQueueItem {
  id: string;
  kind: 'NEW_DONATION' | 'MIDWAY_RETURN';
  hubId: string;
  personName: string;
  sourceLabel?: string;
  etaMinutes: number;
  category: Category;
  size: Size;
  condition: Condition;
  qty: number;
  note?: string;
}

export interface HubOrderItem {
  id: string;
  status: 'ASSIGNED' | 'OUTGOING' | 'PENDING';
  hubId: string;
  volunteerName?: string;
  shelterName: string;
  distanceKm: number;
  etaMinutes?: number;
  requestedAgo?: string;
  summary: string;
  bundleCode?: string;
}

export interface HubSnapshot {
  hubs: Hub[];
  stock: HubStock[];
  bundles: Bundle[];
  ledger: LedgerEvent[];
  incoming: IncomingQueueItem[];
  orders: HubOrderItem[];
}

export interface IntakeParams {
  hubId: string;
  category: Category;
  size: Size;
  condition: Condition;
  qty: number;
  actor: string;
  reason?: string;
}

export interface CreateBundleParams {
  hubId: string;
  items: LineItem[];
  actor: string;
}

export interface MutationOutcome<T = unknown> {
  ok: boolean;
  data?: T;
  error?: {
    code: ErrorCode;
    message: string;
    context?: Record<string, unknown>;
  };
}

// ─── GraphQL strings for live AppSync mode ──────────────────────────────────

const LIST_HUBS_Q = /* GraphQL */ `
  query ListHubs($city: String) {
    listHubs(city: $city) { hubId name address city lat lng hours contact capacity }
  }
`;

const LIST_HUB_STOCK_Q = /* GraphQL */ `
  query ListHubStock($hubId: String!) {
    listHubStock(hubId: $hubId) { hubId category size available allocated committed version }
  }
`;

const LIST_BUNDLES_Q = /* GraphQL */ `
  query ListBundles($hubId: String) {
    listBundles(hubId: $hubId) {
      bundleId hubId city code items totalQty status version createdAt updatedAt claimedBy claimedByName claimedAt
    }
  }
`;

const LIST_LEDGER_Q = /* GraphQL */ `
  query ListLedger($hubId: String!, $limit: Int) {
    listLedger(hubId: $hubId, limit: $limit) {
      eventId type hubId sku delta actor runId bundleId requestId at reason
    }
  }
`;

const CREATE_INTAKE_M = /* GraphQL */ `
  mutation CreateDonationIntake(
    $hubId: String!, $category: String!, $size: String!, $condition: String!, $qty: Int!, $actor: String
  ) {
    createDonationIntake(
      hubId: $hubId, category: $category, size: $size, condition: $condition, qty: $qty, actor: $actor
    ) {
      ok data error { code message context }
    }
  }
`;

const CREATE_BUNDLE_M = /* GraphQL */ `
  mutation CreateBundle($hubId: String!, $items: AWSJSON!, $actor: String) {
    createBundle(hubId: $hubId, items: $items, actor: $actor) {
      ok data error { code message context }
    }
  }
`;

// ─── Local fixture store ────────────────────────────────────────────────────

const DWARKA_HUB: Hub = {
  hubId: CONTENTION_HUB.hubId,
  name: CONTENTION_HUB.name,
  city: CITY,
  address: 'Community Hall, Sector 12, Dwarka, New Delhi',
  lat: CONTENTION_HUB.lat,
  lng: CONTENTION_HUB.lng,
  hours: '08:00–22:00',
  contact: '+91-98000-00012',
  capacity: 500,
};

const DWARKA_STOCK: HubStock[] = [
  { hubId: CONTENTION_HUB.hubId, category: 'BLANKET', size: 'ADULT', available: 200, allocated: 60, committed: 0, version: 1 },
  { hubId: CONTENTION_HUB.hubId, category: 'JACKET', size: 'ADULT', available: 18, allocated: 0, committed: 0, version: 1 },
];

const DWARKA_LEDGER: LedgerEvent[] = [
  {
    eventId: 'evt-dwarka-1',
    hubId: CONTENTION_HUB.hubId,
    type: 'INTAKE',
    sku: 'BLANKET#ADULT',
    delta: 260,
    actor: 'hub-dwarka',
    reason: 'Sector 12 RWA winter drive',
    at: '2026-12-18T08:15:00.000Z',
  },
  {
    eventId: 'evt-dwarka-2',
    hubId: CONTENTION_HUB.hubId,
    type: 'BUNDLE_CREATED',
    sku: 'BLANKET#ADULT',
    delta: 40,
    actor: 'hub-dwarka',
    bundleId: 'B-CONTEST-1',
    reason: 'Packed into B-4F2',
    at: '2026-12-18T09:00:00.000Z',
  },
  {
    eventId: 'evt-dwarka-3',
    hubId: CONTENTION_HUB.hubId,
    type: 'BUNDLE_CREATED',
    sku: 'BLANKET#ADULT',
    delta: 20,
    actor: 'hub-dwarka',
    bundleId: 'B-ALT-1',
    reason: 'Packed into B-9K7',
    at: '2026-12-18T09:05:00.000Z',
  },
  {
    eventId: 'evt-dwarka-4',
    hubId: CONTENTION_HUB.hubId,
    type: 'INTAKE',
    sku: 'JACKET#ADULT',
    delta: 18,
    actor: 'hub-dwarka',
    reason: 'Morning volunteer drop-off',
    at: '2026-12-18T09:20:00.000Z',
  },
];

const INITIAL_INCOMING: IncomingQueueItem[] = [
  {
    id: 'inc-1',
    kind: 'NEW_DONATION',
    hubId: 'H-DWARKA-12',
    personName: 'Aarav Sharma',
    etaMinutes: 6,
    category: 'JACKET',
    size: 'ADULT',
    condition: 'GOOD',
    qty: 7,
    note: '4 Jackets • 3 Blankets (logged as jackets batch)',
  },
  {
    id: 'inc-2',
    kind: 'MIDWAY_RETURN',
    hubId: 'H-DWARKA-12',
    personName: 'Rohan Verma',
    sourceLabel: 'From Shelter B',
    etaMinutes: 4,
    category: 'BLANKET',
    size: 'ADULT',
    condition: 'GOOD',
    qty: 5,
    note: 'Shelter requirement canceled mid-route — redirected here',
  },
  {
    id: 'inc-3',
    kind: 'NEW_DONATION',
    hubId: 'H-ROHINI-7',
    personName: 'Meera Nair',
    etaMinutes: 14,
    category: 'JACKET',
    size: 'ADULT',
    condition: 'NEW',
    qty: 12,
    note: 'Urgent jacket restock from Rohini RWA',
  },
];

const INITIAL_ORDERS: HubOrderItem[] = [
  {
    id: 'ord-1',
    status: 'ASSIGNED',
    hubId: 'H-DWARKA-12',
    volunteerName: 'Kabir Singh',
    shelterName: 'Shelter A',
    distanceKm: 3.2,
    etaMinutes: 5,
    summary: '5 Jackets, 4 Blankets',
    bundleCode: 'B-4F2',
  },
  {
    id: 'ord-2',
    status: 'ASSIGNED',
    hubId: 'H-DWARKA-12',
    volunteerName: 'Priya Patel',
    shelterName: 'Shelter B',
    distanceKm: 5.0,
    etaMinutes: 11,
    summary: '2 Jackets, 4 Blankets',
    bundleCode: 'B-9K7',
  },
  {
    id: 'ord-3',
    status: 'OUTGOING',
    hubId: 'H-DWARKA-12',
    volunteerName: 'Vikram Joshi',
    shelterName: 'Shelter A (Mayapuri)',
    distanceKm: 4.1,
    etaMinutes: 12,
    summary: '6 Jackets, 8 Blankets',
  },
  {
    id: 'ord-4',
    status: 'OUTGOING',
    hubId: 'H-LAJPAT-2',
    volunteerName: 'Neha Kulkarni',
    shelterName: 'Shelter C (Janakpuri)',
    distanceKm: 6.3,
    etaMinutes: 7,
    summary: '25 Blankets',
    bundleCode: 'B-5E8',
  },
  {
    id: 'ord-5',
    status: 'PENDING',
    hubId: 'H-DWARKA-12',
    shelterName: 'Shelter D',
    distanceKm: 7.0,
    requestedAgo: '8 mins ago',
    summary: '5 Blankets',
  },
  {
    id: 'ord-6',
    status: 'PENDING',
    hubId: 'H-CONNAUGHT',
    shelterName: 'Shelter F',
    distanceKm: 4.5,
    requestedAgo: '12 mins ago',
    summary: '4 Jackets, 6 Blankets',
  },
];

const fixtureState: HubSnapshot = {
  hubs: [DWARKA_HUB, ...structuredClone(HUBS)],
  stock: [...structuredClone(DWARKA_STOCK), ...structuredClone(HUB_STOCK)],
  bundles: structuredClone(HUB_BUNDLES),
  ledger: [...structuredClone(DWARKA_LEDGER), ...structuredClone(LEDGER_EVENTS)],
  incoming: structuredClone(INITIAL_INCOMING),
  orders: structuredClone(INITIAL_ORDERS),
};

// ─── Public API ─────────────────────────────────────────────────────────────

export async function fetchHubDirectory(): Promise<Hub[]> {
  if (!BACKEND_READY) {
    return structuredClone(fixtureState.hubs);
  }

  const client = generateClient();
  const res = (await client.graphql({
    query: LIST_HUBS_Q,
    variables: { city: CITY },
  })) as unknown as { data?: { listHubs?: Hub[] } };
  return res.data?.listHubs ?? [];
}

function parseJsonValue<T>(raw: unknown): T | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }
  return raw as T;
}

export async function fetchHubSnapshot(hubId: string): Promise<HubSnapshot> {
  if (!BACKEND_READY) {
    return {
      hubs: structuredClone(fixtureState.hubs),
      stock: structuredClone(fixtureState.stock.filter((s) => s.hubId === hubId)),
      bundles: structuredClone(
        fixtureState.bundles
          .filter((b) => b.hubId === hubId)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ),
      ledger: structuredClone(
        fixtureState.ledger
          .filter((l) => l.hubId === hubId)
          .sort((a, b) => b.at.localeCompare(a.at)),
      ),
      incoming: structuredClone(fixtureState.incoming.filter((i) => i.hubId === hubId)),
      orders: structuredClone(fixtureState.orders.filter((o) => o.hubId === hubId)),
    };
  }

  const client = generateClient();
  const [hubsRes, stockRes, bundlesRes, ledgerRes] = (await Promise.all([
    client.graphql({ query: LIST_HUBS_Q, variables: { city: CITY } }),
    client.graphql({ query: LIST_HUB_STOCK_Q, variables: { hubId } }),
    client.graphql({ query: LIST_BUNDLES_Q, variables: { hubId } }),
    client.graphql({ query: LIST_LEDGER_Q, variables: { hubId, limit: 50 } }),
  ])) as unknown as [
    { data?: { listHubs?: Hub[] } },
    { data?: { listHubStock?: HubStock[] } },
    { data?: { listBundles?: Bundle[] } },
    { data?: { listLedger?: LedgerEvent[] } },
  ];

  const bundles = (bundlesRes.data?.listBundles ?? []).map((b) => ({
    ...b,
    items: parseJsonValue<LineItem[]>(b.items) ?? [],
  }));

  return {
    hubs: hubsRes.data?.listHubs ?? [],
    stock: stockRes.data?.listHubStock ?? [],
    bundles,
    ledger: ledgerRes.data?.listLedger ?? [],
    incoming: [],
    orders: [],
  };
}

export async function submitDonationIntake(params: IntakeParams): Promise<MutationOutcome> {
  if (!BACKEND_READY) {
    if (params.qty <= 0 || !Number.isInteger(params.qty)) {
      return {
        ok: false,
        error: { code: 'INSUFFICIENT_STOCK', message: 'Quantity must be a positive whole number.' },
      };
    }

    const now = new Date().toISOString();
    const stockSku = makeSku(params.category, params.size);
    const recycled = params.condition === 'WORN';

    if (!recycled) {
      const existing = fixtureState.stock.find(
        (s) => s.hubId === params.hubId && s.category === params.category && s.size === params.size,
      );
      if (existing) {
        existing.available += params.qty;
        existing.version += 1;
      } else {
        fixtureState.stock.push({
          hubId: params.hubId,
          category: params.category,
          size: params.size,
          available: params.qty,
          allocated: 0,
          committed: 0,
          version: 1,
        });
      }
    }

    fixtureState.ledger.push({
      eventId: `E-${Math.random().toString(16).slice(2, 10)}`,
      hubId: params.hubId,
      type: 'INTAKE',
      sku: stockSku,
      delta: recycled ? 0 : params.qty,
      actor: params.actor,
      at: now,
      reason:
        params.reason ??
        (recycled
          ? `WORN (${params.qty} units) routed to recycling`
          : `Donation intake (${params.condition})`),
    });

    return { ok: true, data: { recycled } };
  }

  const client = generateClient();
  const res = (await client.graphql({
    query: CREATE_INTAKE_M,
    variables: params,
  })) as unknown as {
    data?: {
      createDonationIntake?: {
        ok: boolean;
        data?: string | null;
        error?: { code: ErrorCode; message: string; context?: string | null } | null;
      };
    };
  };

  const payload = res.data?.createDonationIntake;
  if (!payload) {
    return { ok: false, error: { code: 'STALE_VERSION', message: 'No response from server.' } };
  }
  return {
    ok: payload.ok,
    data: parseJsonValue(payload.data),
    error: payload.error
      ? {
          code: payload.error.code,
          message: payload.error.message,
          context: parseJsonValue<Record<string, unknown>>(payload.error.context),
        }
      : undefined,
  };
}

export async function submitCreateBundle(params: CreateBundleParams): Promise<MutationOutcome<Bundle>> {
  if (!BACKEND_READY) {
    const cleanItems = params.items.filter((i) => i.qty > 0);
    if (cleanItems.length === 0) {
      return {
        ok: false,
        error: { code: 'INSUFFICIENT_STOCK', message: 'Add at least one item to pack a bundle.' },
      };
    }

    for (const item of cleanItems) {
      const row = fixtureState.stock.find(
        (s) => s.hubId === params.hubId && s.category === item.category && s.size === item.size,
      );
      const avail = row?.available ?? 0;
      if (avail < item.qty) {
        return {
          ok: false,
          error: {
            code: 'INSUFFICIENT_STOCK',
            message: `Only ${avail} available for ${makeSku(item.category, item.size)} (requested ${item.qty}).`,
            context: {
              hubId: params.hubId,
              sku: makeSku(item.category, item.size),
              requestedQty: item.qty,
              availableQty: avail,
            },
          },
        };
      }
    }

    const now = new Date().toISOString();
    const hub = fixtureState.hubs.find((h) => h.hubId === params.hubId);
    const code = `B-${Math.random().toString(16).slice(2, 5).toUpperCase()}`;
    const bundle: Bundle = {
      bundleId: `b-${Math.random().toString(16).slice(2, 8)}`,
      hubId: params.hubId,
      city: hub?.city ?? CITY,
      code,
      items: cleanItems,
      totalQty: cleanItems.reduce((sum, i) => sum + i.qty, 0),
      status: 'AVAILABLE',
      version: 0,
      createdAt: now,
      updatedAt: now,
    };

    for (const item of cleanItems) {
      const row = fixtureState.stock.find(
        (s) => s.hubId === params.hubId && s.category === item.category && s.size === item.size,
      )!;
      row.available -= item.qty;
      row.allocated += item.qty;
      row.version += 1;

      fixtureState.ledger.push({
        eventId: `E-${Math.random().toString(16).slice(2, 10)}`,
        hubId: params.hubId,
        type: 'BUNDLE_CREATED',
        sku: makeSku(item.category, item.size),
        delta: item.qty,
        actor: params.actor,
        bundleId: bundle.bundleId,
        at: now,
        reason: `Packed into ${code}`,
      });
    }

    fixtureState.bundles.push(bundle);
    return { ok: true, data: bundle };
  }

  const client = generateClient();
  const res = (await client.graphql({
    query: CREATE_BUNDLE_M,
    variables: {
      hubId: params.hubId,
      items: JSON.stringify(params.items),
      actor: params.actor,
    },
  })) as unknown as {
    data?: {
      createBundle?: {
        ok: boolean;
        data?: string | null;
        error?: { code: ErrorCode; message: string; context?: string | null } | null;
      };
    };
  };

  const payload = res.data?.createBundle;
  if (!payload) {
    return { ok: false, error: { code: 'STALE_VERSION', message: 'No response from server.' } };
  }
  return {
    ok: payload.ok,
    data: parseJsonValue<Bundle>(payload.data),
    error: payload.error
      ? {
          code: payload.error.code,
          message: payload.error.message,
          context: parseJsonValue<Record<string, unknown>>(payload.error.context),
        }
      : undefined,
  };
}

export async function confirmIncomingQueueItem(
  item: IncomingQueueItem,
  actor: string,
): Promise<MutationOutcome> {
  const res = await submitDonationIntake({
    hubId: item.hubId,
    category: item.category,
    size: item.size,
    condition: item.condition,
    qty: item.qty,
    actor,
    reason:
      item.kind === 'MIDWAY_RETURN'
        ? `Midway return received from ${item.personName} (${item.sourceLabel ?? 'rerouted'})`
        : `Incoming donation from ${item.personName}`,
  });

  if (res.ok) {
    fixtureState.incoming = fixtureState.incoming.filter((i) => i.id !== item.id);
  }
  return res;
}

export function markOrderHandedOver(orderId: string): void {
  const order = fixtureState.orders.find((o) => o.id === orderId);
  if (order) {
    order.status = 'OUTGOING';
  }
}
