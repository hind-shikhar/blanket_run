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
    return { ok: true, data: j<T>(r.data, {} as T) };
  }
  return {
    ok: false,
    error: {
      code: (r.error?.code ?? 'NETWORK') as ApiError['code'],
      message: r.error?.message ?? 'That did not work.',
      context: j<Record<string, unknown> | null>(r.error?.context, null),
    },
  };
}

async function gql<T>(query: string, variables: Record<string, unknown>, pick: string): Promise<ApiResult<T>> {
  if (!client) return { ok: false, error: { code: 'NOT_IMPLEMENTED', message: 'Fixture mode — no backend configured.', context: null } };
  try {
    const res = (await client.graphql({ query, variables })) as {
      data?: Record<string, unknown>;
      errors?: Array<{ message?: string }>;
    };
    if (res.errors?.length) {
      const detail = res.errors.map((e) => e.message).join(' | ');
      console.error(`[api] ${pick} rejected by AppSync:`, detail);
      return { ok: false, error: { code: 'NETWORK', message: detail, context: null } };
    }
    return unwrap<T>(res.data?.[pick]);
  } catch (e) {
    const errs = (e as { errors?: Array<{ message?: string }> }).errors;
    if (errs?.length) {
      const detail = errs.map((x) => x.message).join(' | ');
      console.error(`[api] ${pick} rejected by AppSync:`, detail);
      return { ok: false, error: { code: 'NETWORK', message: detail, context: null } };
    }
    return { ok: false, error: netError(e) };
  }
}

/**
 * `fallback` is the FIXTURE-MODE answer, and only that.
 *
 * It used to be returned whenever a read failed, backend or no backend. So a
 * screen whose reads were all failing against the real API rendered a full,
 * plausible board of seed data with the header badge still reading "live" —
 * which is how the broken reads survived a whole day unnoticed. A system whose
 * entire argument is "never tell a volunteer something that is not true" must
 * not do that: with a backend configured, a failed read yields nothing, every
 * screen already draws an honest empty state, and the console carries the
 * reason.
 */
async function gqlList<T>(
  query: string,
  variables: Record<string, unknown>,
  pick: string,
  fallback: T[],
  normalise: (row: Record<string, unknown>) => T = (row) => row as T,
): Promise<T[]> {
  if (!client) return fallback;
  try {
    const res = (await client.graphql({ query, variables })) as {
      data?: Record<string, unknown>;
      errors?: Array<{ message?: string }>;
    };
    // A GraphQL *validation* error still resolves with HTTP 200 and data:null.
    // Silently falling back to fixtures here is how a browser run showed a full
    // board while every single read was failing -- so it is loud now.
    if (res.errors?.length) {
      console.error(`[api] ${pick} rejected by AppSync:`, res.errors.map((e) => e.message).join(' | '));
      return [];
    }
    const rows = (res.data?.[pick] as Array<Record<string, unknown>> | null) ?? [];
    return rows.map(normalise);
  } catch (e) {
    const errs = (e as { errors?: Array<{ message?: string }> }).errors;
    if (errs?.length) console.error(`[api] ${pick} rejected by AppSync:`, errs.map((x) => x.message).join(' | '));
    return [];
  }
}

/**
 * AWSJSON travels as a string, so every read parses. It parses in a LOOP
 * because a Lambda that stringifies the field itself double-encodes it:
 * AppSync then encodes the string, and one JSON.parse yields a string, not
 * the array. That is what crashed the lost-claim card with
 * "alternatives.map is not a function". Our own Lambdas no longer do it;
 * this keeps a teammate's from breaking a screen.
 */
function j<T>(v: unknown, fallback: T): T {
  let cur = v;
  for (let i = 0; i < 4 && typeof cur === 'string'; i++) {
    try { cur = JSON.parse(cur) as unknown; } catch { return fallback; }
  }
  return cur == null ? fallback : (cur as T);
}

const asBundle = (r: Record<string, unknown>): BundleView =>
  ({ ...r, items: j<LineItem[]>(r['items'], []) }) as BundleView;

const asRequest = (r: Record<string, unknown>): RequestView =>
  ({
    ...r,
    items: j<LineItem[]>(r['items'], []),
    amendmentDiff: j<RequestView['amendmentDiff']>(r['amendmentDiff'], undefined),
  }) as RequestView;

const asRun = (r: Record<string, unknown>): RunView =>
  ({
    ...r,
    snapshotItems: j<LineItem[]>(r['snapshotItems'], []),
    stops: j<RunView['stops']>(r['stops'], []),
  }) as RunView;

// ─── Reads ──────────────────────────────────────────────────────────────────

export interface BundleView {
  bundleId: string; hubId: string; city: string; status: string; version: number;
  items: LineItem[]; totalQty: number; updatedAt: string;
  claimedBy?: string | null; claimedByName?: string | null;
  /** Set when splitBundle carved this one off another: the parent's code. */
  splitFrom?: string | null;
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
  claimedAt: string; startedAt?: string | null;
  stops: Array<{ kind: string; address: string; lat: number; lng: number }>;
  deliveredQty?: number | null; variance?: number | null;
}

export interface HubView { hubId: string; name: string; address: string; lat: number; lng: number; city: string }
export interface StockView { hubId: string; category: string; size: string; available: number; allocated: number; committed: number }
export interface LedgerView { eventId: string; at: string; type: string; sku?: string | null; delta?: number | null; actor?: string | null; reason?: string | null }

/**
 * Selection sets. `items`, `stops`, `snapshotItems` and `amendmentDiff` are
 * AWSJSON -- GraphQL LEAVES. Sub-selecting them ({ category size qty }) is a
 * validation error, and `Run.deliveredQty` / `Run.variance` are not fields at
 * all: they are confirmDelivery's result. Every read failed on this until a
 * real browser run surfaced it; tsc cannot see inside a query string.
 */
const F = {
  bundle: 'bundleId hubId city status version totalQty updatedAt claimedBy claimedByName splitFrom items',
  request: 'requestId shelterId city status version requestedQty committedQty deliveredQty priority neededBy amendmentSummary amendmentMaterial amendmentDiff items',
  run: 'runId volunteerId status hubId shelterId bundleId requestId requestVersionSeen claimedAt startedAt snapshotItems stops',
};

export const listBoardBundles = (city: string) =>
  gqlList<BundleView>(`query($city:String!){listBoardBundles(city:$city){${F.bundle}}}`, { city }, 'listBoardBundles', fx.bundles(), asBundle);

export const listOpenNeeds = (city: string) =>
  gqlList<RequestView>(`query($city:String!){listOpenNeeds(city:$city){${F.request}}}`, { city }, 'listOpenNeeds', fx.requests(), asRequest);

export const listRequests = (shelterId: string) =>
  gqlList<RequestView>(`query($shelterId:String!){listRequests(shelterId:$shelterId){${F.request}}}`, { shelterId }, 'listRequests', fx.requests(), asRequest);

export const listRuns = (volunteerId: string, status?: string) =>
  gqlList<RunView>(`query($volunteerId:String!,$status:String){listRuns(volunteerId:$volunteerId,status:$status){${F.run}}}`, { volunteerId, status }, 'listRuns', fx.runs(status), asRun);

export const listHubs = (city: string) =>
  gqlList<HubView>(`query($city:String!){listHubs(city:$city){hubId name address lat lng city}}`, { city }, 'listHubs', fx.hubs());

export const listHubStock = (hubId: string) =>
  gqlList<StockView>(`query($hubId:String!){listHubStock(hubId:$hubId){hubId category size available allocated committed}}`, { hubId }, 'listHubStock', fx.stock(hubId));

export const listBundles = (hubId: string) =>
  gqlList<BundleView>(`query($hubId:String!){listBundles(hubId:$hubId){${F.bundle}}}`, { hubId }, 'listBundles', fx.bundles(hubId), asBundle);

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
      query: `mutation($bundleId:String!,$hubId:String!,$requestId:String!,$shelterId:String!,$volunteerId:String!,$volunteerName:String,$qty:Int!,$expectedBundleVersion:Int!,$expectedRequestVersion:Int!,$idempotencyKey:String!){
        claimBundle(bundleId:$bundleId,hubId:$hubId,requestId:$requestId,shelterId:$shelterId,volunteerId:$volunteerId,volunteerName:$volunteerName,qty:$qty,expectedBundleVersion:$expectedBundleVersion,expectedRequestVersion:$expectedRequestVersion,idempotencyKey:$idempotencyKey){
          ok alternatives
          data { runId bundleId requestId claimedAt replayed }
          error { code message context }
        }
      }`,
      variables: input,
    })) as { data?: { claimBundle?: unknown }; errors?: Array<{ message?: string }> };
    if (res.errors?.length) {
      const detail = res.errors.map((e) => e.message).join(' | ');
      console.error('[api] claimBundle rejected by AppSync:', detail);
      return { ok: false, error: { code: 'NETWORK', message: detail, context: null } };
    }
    const raw = res.data?.claimBundle as { alternatives?: string | null } | undefined;
    const base = unwrap<ClaimOk>(raw);
    const alternatives = j<BundleAlternativeView[]>(raw?.alternatives, []);
    return { ...base, alternatives };
  } catch (e) {
    const errs = (e as { errors?: Array<{ message?: string }> }).errors;
    if (errs?.length) {
      const detail = errs.map((x) => x.message).join(' | ');
      console.error('[api] claimBundle rejected by AppSync:', detail);
      return { ok: false, error: { code: 'NETWORK', message: detail, context: null } };
    }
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

/**
 * Carve a smaller bundle out of an AVAILABLE one. `items` is the part to take
 * OFF. Returns the new bundle's code, which the caller then claims.
 */
export const splitBundle = (v: { bundleId: string; hubId: string; items: LineItem[]; actor?: string }) =>
  gql<{
    bundleId: string; newBundleId: string;
    taken: LineItem[]; takenQty: number; remainder: LineItem[]; remainderQty: number;
  }>(
    `mutation($bundleId:String!,$hubId:String!,$items:AWSJSON!,$actor:String){splitBundle(bundleId:$bundleId,hubId:$hubId,items:$items,actor:$actor){ok data error { code message context }}}`,
    { ...v, items: JSON.stringify(v.items) }, 'splitBundle');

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

/**
 * W7 — the volunteer collected the bundle and is driving. CLAIMED -> IN_PROGRESS.
 * `alreadyStarted` comes back true for a double tap on a bad connection, which
 * is a success, not an error: the run is on the road either way.
 */
export const startRun = (v: { runId: string; volunteerId: string; actor?: string }) =>
  gql<{ runId: string; status: string; startedAt: string; alreadyStarted: boolean }>(
    `mutation($runId:String!,$volunteerId:String!,$actor:String){startRun(runId:$runId,volunteerId:$volunteerId,actor:$actor){ok data error { code message context }}}`,
    v, 'startRun');

// ─── Subscriptions (§6 — Aaryaa's board, Parth's amendment card) ────────────

/**
 * §W5.4 — a claimed bundle must leave every board within ~1s.
 *
 * The payload is ClaimBundleResult, NOT a Bundle: `.for(claimBundle)` ties a
 * subscription to its mutation's return type. Selecting Bundle fields here was
 * a validation error on every connect, the error handler swallowed it, and the
 * board sat on "polling" forever while claimed bundles stayed on screen.
 * So: the event says a claim HAPPENED, and the board refetches.
 *
 * `onStatus` reports whether the socket is up, which is what the live/polling
 * badge should have been reading all along -- it was only ever set when a
 * message arrived, so a healthy idle socket still read as "polling".
 *
 * The `city` argument is deliberately NOT sent, for the same reason the
 * amendment subscription drops `requestId`: AppSync matches a subscription's
 * arguments against the fields the mutation RETURNS, and ClaimBundleResult has
 * no `city`. Sending it matched nothing, so this subscription never fired at
 * all — a bundle claimed by one volunteer stayed on every other board until
 * they reloaded, which is precisely what §W5.4 forbids. It went unnoticed
 * because the badge above turns green when nothing has errored, so a dead
 * socket still read as "live". Proven by scripts/e2e/live-updates.mjs: before
 * this, a watching volunteer's board still listed a claimed bundle after 15s.
 */
export function onClaimHappened(
  city: string,
  cb: (claimedBundleId: string | null) => void,
  onStatus?: (live: boolean) => void,
): () => void {
  if (!client) return () => {};
  let closed = false;
  const sub = (client.graphql({
    query: `subscription{onBundleChanged{ok data { bundleId } }}`,
  }) as { subscribe: (o: { next: (v: unknown) => void; error: (e: unknown) => void }) => { unsubscribe: () => void } }).subscribe({
    next: (v) => {
      onStatus?.(true);
      const d = (v as { data?: { onBundleChanged?: { data?: { bundleId?: string } | null } } })
        .data?.onBundleChanged?.data;
      cb(d?.bundleId ?? null);
    },
    error: (e) => {
      if (closed) return;
      onStatus?.(false);
      console.error('[api] onBundleChanged subscription failed:', e);
    },
  });
  // No "connected" event is exposed; if nothing has errored by now, it is up.
  const t = setTimeout(() => { if (!closed) onStatus?.(true); }, 1500);
  return () => { closed = true; clearTimeout(t); sub.unsubscribe(); };
}

/**
 * Same shape of problem: the payload is MutationResult, not a ShelterRequest.
 * The event says WHICH request was amended; the caller refetches it.
 *
 * The `requestId` argument is deliberately NOT sent.
 *
 * AppSync matches a subscription's arguments against the fields the mutation
 * actually returns, and amendRequest returns `{ ok, data, error }` — the
 * requestId lives inside `data`, which is an AWSJSON string AppSync cannot see
 * into. Passing the argument therefore matched nothing and the subscription
 * never fired at all: a shelter could amend mid-route and the volunteer's
 * Amendment Card never appeared, which is the whole of §3.3. Verified by
 * scripts/e2e/amendment.mjs by a controlled A/B against the deployed API: with
 * the argument the card never arrives, without it the card arrives live. Every amendment now wakes every subscribed volunteer and each
 * re-reads only their own runs — the same trade onBundleChanged already makes,
 * and at one city's scale it costs a refetch nobody notices.
 */
export function onRequestAmended(requestId: string, cb: (amendedRequestId: string) => void): () => void {
  if (!client) return () => {};
  const sub = (client.graphql({
    query: `subscription{onRequestAmended{ok data}}`,
  }) as { subscribe: (o: { next: (v: unknown) => void; error: (e: unknown) => void }) => { unsubscribe: () => void } }).subscribe({
    next: (v) => {
      const d = j<{ requestId?: string } | null>(
        (v as { data?: { onRequestAmended?: { data?: unknown } } }).data?.onRequestAmended?.data,
        null,
      );
      cb(d?.requestId ?? requestId);
    },
    error: (e) => console.error('[api] onRequestAmended subscription failed:', e),
  });
  return () => sub.unsubscribe();
}
