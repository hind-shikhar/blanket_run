/**
 * apps/web/src/api.ts — the one place the app talks to AppSync.
 *
 * OWNER: Shikhar (platform). Every screen imports from here rather than calling
 * generateClient itself, for two reasons: the fixture fallback below keeps all
 * four people building with no backend at all (§8 decoupler), and the §6 error
 * envelope is unwrapped in exactly one place, so a screen can never forget to
 * read `error.code` and render a bare "something went wrong".
 *
 * Deliberately not typed against `Schema`: apps/web does not include amplify/
 * in its tsconfig, and widening it to reach across would drag CDK types into
 * the browser build. The op shapes are hand-declared and checked here instead.
 */

import { generateClient } from 'aws-amplify/api';
import type { ErrorCode, LineItem } from '@blanket-run/domain';
import { BACKEND_READY } from './session.js';
import * as fx from './fixtures.js';

export interface ApiError {
  code: ErrorCode | 'VALIDATION' | 'NOT_FOUND' | 'NETWORK' | 'NOT_IMPLEMENTED';
  message: string;
  context: Record<string, unknown> | null;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

const client = BACKEND_READY ? generateClient() : null;

const netError = (e: unknown): ApiError => ({
  code: 'NETWORK',
  message: e instanceof Error ? e.message : 'The network dropped. Try again.',
  context: null,
});

/** Unwraps the §6 envelope. `data` and `context` arrive as AWSJSON strings. */
function unwrap<T>(raw: unknown): ApiResult<T> {
  const r = raw as {
    ok?: boolean;
    data?: unknown;
    error?: { code?: string; message?: string; context?: string | null } | null;
  } | null;

  if (!r) return { ok: false, error: netError(null) };
  if (r.ok) {
    const d = typeof r.data === 'string' ? (JSON.parse(r.data) as T) : (r.data as T);
    return { ok: true, data: d };
  }
  return {
    ok: false,
    error: {
      code: (r.error?.code ?? 'NETWORK') as ApiError['code'],
      message: r.error?.message ?? 'That did not work.',
      context: r.error?.context ? (JSON.parse(r.error.context) as Record<string, unknown>) : null,
    },
  };
}

async function gql<T>(query: string, variables: Record<string, unknown>, pick: string): Promise<ApiResult<T>> {
  if (!client) return { ok: false, error: { code: 'NOT_IMPLEMENTED', message: 'Fixture mode — no backend configured.', context: null } };
  try {
    const res = (await client.graphql({ query, variables })) as { data?: Record<string, unknown> };
    return unwrap<T>(res.data?.[pick]);
  } catch (e) {
    return { ok: false, error: netError(e) };
  }
}

async function gqlList<T>(query: string, variables: Record<string, unknown>, pick: string, fallback: T[]): Promise<T[]> {
  if (!client) return fallback;
  try {
    const res = (await client.graphql({ query, variables })) as { data?: Record<string, unknown> };
    return (res.data?.[pick] as T[] | null) ?? [];
  } catch {
    return fallback;
  }
}

// ─── Reads ──────────────────────────────────────────────────────────────────

export interface BundleView {
  bundleId: string; hubId: string; city: string; status: string; version: number;
  items: LineItem[]; totalQty: number; updatedAt: string;
  claimedBy?: string | null; claimedByName?: string | null;
}

export interface RequestView {
  requestId: string; shelterId: string; city: string; status: string; version: number;
  items: LineItem[]; requestedQty: number; committedQty: number; deliveredQty: number;
  priority: string; neededBy: string;
  amendmentDiff?: unknown; amendmentSummary?: string | null; amendmentMaterial?: boolean | null;
}

export interface RunView {
  runId: string; volunteerId: string; status: string; hubId: string; shelterId: string;
  bundleId: string; requestId: string; snapshotItems: LineItem[]; requestVersionSeen: number;
  startedAt: string; stops: Array<{ kind: string; address: string; lat: number; lng: number }>;
  deliveredQty?: number | null; variance?: number | null;
}

export interface HubView { hubId: string; name: string; address: string; lat: number; lng: number; city: string }
export interface StockView { hubId: string; category: string; size: string; available: number; allocated: number; committed: number }
export interface LedgerView { eventId: string; at: string; type: string; sku?: string | null; delta?: number | null; actor?: string | null; reason?: string | null }

const F = {
  bundle: 'bundleId hubId city status version totalQty updatedAt claimedBy claimedByName items { category size qty }',
  request: 'requestId shelterId city status version requestedQty committedQty deliveredQty priority neededBy amendmentSummary amendmentMaterial items { category size qty }',
  run: 'runId volunteerId status hubId shelterId bundleId requestId requestVersionSeen startedAt deliveredQty variance snapshotItems { category size qty } stops { kind address lat lng }',
};

export const listBoardBundles = (city: string) =>
  gqlList<BundleView>(`query($city:String!){listBoardBundles(city:$city){${F.bundle}}}`, { city }, 'listBoardBundles', fx.bundles());

export const listOpenNeeds = (city: string) =>
  gqlList<RequestView>(`query($city:String!){listOpenNeeds(city:$city){${F.request}}}`, { city }, 'listOpenNeeds', fx.requests());

export const listRequests = (shelterId: string) =>
  gqlList<RequestView>(`query($shelterId:String!){listRequests(shelterId:$shelterId){${F.request}}}`, { shelterId }, 'listRequests', fx.requests());

export const listRuns = (volunteerId: string, status?: string) =>
  gqlList<RunView>(`query($volunteerId:String!,$status:String){listRuns(volunteerId:$volunteerId,status:$status){${F.run}}}`, { volunteerId, status }, 'listRuns', fx.runs(status));

export const listHubs = (city: string) =>
  gqlList<HubView>(`query($city:String!){listHubs(city:$city){hubId name address lat lng city}}`, { city }, 'listHubs', fx.hubs());

export const listHubStock = (hubId: string) =>
  gqlList<StockView>(`query($hubId:String!){listHubStock(hubId:$hubId){hubId category size available allocated committed}}`, { hubId }, 'listHubStock', fx.stock(hubId));

export const listBundles = (hubId: string) =>
  gqlList<BundleView>(`query($hubId:String!){listBundles(hubId:$hubId){${F.bundle}}}`, { hubId }, 'listBundles', fx.bundles(hubId));

export const listLedger = (hubId: string, limit = 25) =>
  gqlList<LedgerView>(`query($hubId:String!,$limit:Int){listLedger(hubId:$hubId,limit:$limit){eventId at type sku delta actor reason}}`, { hubId, limit }, 'listLedger', fx.ledger());

// ─── Mutations ──────────────────────────────────────────────────────────────

export interface ClaimOk { runId: string; bundleId: string; requestId: string; claimedAt: string; replayed: boolean }

/**
 * The claim. Returns the §6 envelope plus `alternatives`, which only this
 * mutation carries — the loser's three ranked options (§3.1 step 2).
 */
export async function claimBundle(input: {
  bundleId: string; hubId: string; requestId: string; shelterId: string;
  volunteerId: string; volunteerName?: string; qty: number;
  expectedBundleVersion: number; expectedRequestVersion: number; idempotencyKey: string;
}): Promise<ApiResult<ClaimOk> & { alternatives?: BundleAlternativeView[] }> {
  if (!client) {
    return { ok: false, error: { code: 'NOT_IMPLEMENTED', message: 'Fixture mode — no backend configured.', context: null } };
  }
  try {
    const res = (await client.graphql({
      query: `mutation($input:ClaimBundleInput!){claimBundle(input:$input){ok alternatives data { runId bundleId requestId claimedAt replayed } error { code message context }}}`,
      variables: { input },
    })) as { data?: { claimBundle?: unknown } };
    const raw = res.data?.claimBundle as { alternatives?: string | null } | undefined;
    const base = unwrap<ClaimOk>(raw);
    const alternatives = raw?.alternatives ? (JSON.parse(raw.alternatives) as BundleAlternativeView[]) : [];
    return { ...base, alternatives };
  } catch (e) {
    return { ok: false, error: netError(e) };
  }
}

export interface BundleAlternativeView {
  bundleId: string; hubId: string; hubName?: string; totalQty: number;
  distanceKm?: number; distanceLabel?: string; coverage?: number; reason?: string;
  version?: number; items?: LineItem[];
}

export const createDonationIntake = (v: { hubId: string; category: string; size: string; condition: string; qty: number; actor?: string }) =>
  gql<{ hubId: string; sku: string; qty: number; counter: string }>(
    `mutation($hubId:String!,$category:String!,$size:String!,$condition:String!,$qty:Int!,$actor:String){createDonationIntake(hubId:$hubId,category:$category,size:$size,condition:$condition,qty:$qty,actor:$actor){ok data error { code message context }}}`,
    v, 'createDonationIntake');

export const createBundle = (v: { hubId: string; items: LineItem[]; actor?: string }) =>
  gql<{ bundleId: string; totalQty: number }>(
    `mutation($hubId:String!,$items:AWSJSON!,$actor:String){createBundle(hubId:$hubId,items:$items,actor:$actor){ok data error { code message context }}}`,
    { ...v, items: JSON.stringify(v.items) }, 'createBundle');

export const createRequest = (v: { shelterId: string; items: LineItem[]; priority: string; neededBy?: string; actor?: string }) =>
  gql<{ requestId: string; requestedQty: number }>(
    `mutation($shelterId:String!,$items:AWSJSON!,$priority:String!,$neededBy:String,$actor:String){createRequest(shelterId:$shelterId,items:$items,priority:$priority,neededBy:$neededBy,actor:$actor){ok data error { code message context }}}`,
    { ...v, items: JSON.stringify(v.items) }, 'createRequest');

export const amendRequest = (v: { shelterId: string; requestId: string; items: LineItem[]; expectedVersion: number; actor?: string }) =>
  gql<{ requestId: string; version: number; summary: string; diff: unknown[] }>(
    `mutation($shelterId:String!,$requestId:String!,$items:AWSJSON!,$expectedVersion:Int!,$actor:String){amendRequest(shelterId:$shelterId,requestId:$requestId,items:$items,expectedVersion:$expectedVersion,actor:$actor){ok data error { code message context }}}`,
    { ...v, items: JSON.stringify(v.items) }, 'amendRequest');

export const confirmDelivery = (v: {
  runId: string; volunteerId: string; shelterId: string; requestId: string; hubId: string;
  deliveredItems: LineItem[]; receivedBy?: string;
}) =>
  gql<{ runId: string; deliveredQty: number; variance: number; returnedToAvailable: number; requestStatus: string }>(
    `mutation($runId:String!,$volunteerId:String!,$shelterId:String!,$requestId:String!,$hubId:String!,$deliveredItems:AWSJSON!,$receivedBy:String){confirmDelivery(runId:$runId,volunteerId:$volunteerId,shelterId:$shelterId,requestId:$requestId,hubId:$hubId,deliveredItems:$deliveredItems,receivedBy:$receivedBy){ok data error { code message context }}}`,
    { ...v, deliveredItems: JSON.stringify(v.deliveredItems) }, 'confirmDelivery');

// ─── Subscriptions (§6 — Aaryaa's board, Parth's amendment card) ────────────

export function onBundleChanged(city: string, cb: (b: BundleView) => void): () => void {
  if (!client) return () => {};
  const sub = (client.graphql({
    query: `subscription($city:String!){onBundleChanged(city:$city){${F.bundle}}}`,
    variables: { city },
  }) as { subscribe: (o: { next: (v: unknown) => void; error: (e: unknown) => void }) => { unsubscribe: () => void } }).subscribe({
    next: (v) => {
      const b = (v as { data?: { onBundleChanged?: BundleView } }).data?.onBundleChanged;
      if (b) cb(b);
    },
    error: () => {},
  });
  return () => sub.unsubscribe();
}

export function onRequestAmended(requestId: string, cb: (r: RequestView) => void): () => void {
  if (!client) return () => {};
  const sub = (client.graphql({
    query: `subscription($requestId:String!){onRequestAmended(requestId:$requestId){${F.request}}}`,
    variables: { requestId },
  }) as { subscribe: (o: { next: (v: unknown) => void; error: (e: unknown) => void }) => { unsubscribe: () => void } }).subscribe({
    next: (v) => {
      const r = (v as { data?: { onRequestAmended?: RequestView } }).data?.onRequestAmended;
      if (r) cb(r);
    },
    error: () => {},
  });
  return () => sub.unsubscribe();
}
