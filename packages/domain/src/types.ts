/**
 * packages/domain/types.ts — THE hand-written contract (MASTER_PLAN §8).
 *
 * OWNER: Parth. Written here on 18 Dec as the v0 contract because the repo was
 * empty and all four workstreams compile against it. The Amplify schema
 * CONFORMS TO THIS FILE; this file is never generated from the schema.
 */

// ─── Catalogue (§5, keep it small) ──────────────────────────────────────────

export const CATEGORIES = ['BLANKET', 'JACKET', 'SLEEPING_BAG', 'WARM_WEAR'] as const;
export type Category = (typeof CATEGORIES)[number];

export const SIZES = ['ADULT', 'CHILD', 'INFANT'] as const;
export type Size = (typeof SIZES)[number];

export const CONDITIONS = ['NEW', 'GOOD', 'WORN'] as const;
export type Condition = (typeof CONDITIONS)[number];

/** Only NEW | GOOD are dispatchable; WORN routes to the recycling bucket. */
export const DISPATCHABLE: readonly Condition[] = ['NEW', 'GOOD'];

/** A stock-keeping unit is category#size. Condition is tracked on the ledger event. */
export type Sku = `${Category}#${Size}`;

export interface LineItem {
  category: Category;
  size: Size;
  qty: number;
}

// ─── Status enums ───────────────────────────────────────────────────────────

export const BUNDLE_STATUSES = [
  'AVAILABLE',
  'HELD', // [v2] — never produced by v1 code, but the enum is frozen now.
  'CLAIMED',
  'DELIVERED',
  'CANCELLED',
] as const;
export type BundleStatus = (typeof BUNDLE_STATUSES)[number];

// AMENDED is a first-class status, not a flag: §9 requires a fixture slice of
// requests in OPEN/PARTIAL/AMENDED, and the board colours it as 'reroute'
// rather than 'available' — a volunteer already driving to an amended request
// must stop and read the card before arriving.
export const REQUEST_STATUSES = ['OPEN', 'PARTIAL', 'AMENDED', 'CLOSED', 'CANCELLED'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

// CLAIMED is the run's first state, not a synonym for IN_PROGRESS. A claim is a
// promise ("this bundle is mine"); setting off is a separate, later fact that
// only the volunteer knows. Keeping them apart is what lets §5 access pattern 7
// -- SK begins_with RUN#IN_PROGRESS -- mean "actually on the road" rather than
// "has at some point tapped Claim", and it gives startRun (W7) a transition to
// make. The hub reads the same distinction on its activity feed: a bundle that
// is claimed but not collected is still sitting on the floor.
export const RUN_STATUSES = ['CLAIMED', 'IN_PROGRESS', 'DELIVERED', 'CANCELLED'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const PRIORITIES = ['CRITICAL', 'HIGH', 'NORMAL'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ROLES = ['hub', 'shelter', 'volunteer'] as const;
export type Role = (typeof ROLES)[number];

// ─── Entities (§5 — PK/SK shapes live in keys.ts) ───────────────────────────

export interface Hub {
  hubId: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  hours?: string;
  contact?: string;
  capacity?: number;
}

/**
 * Hub stock aggregate. §5: every quantity lives in exactly ONE counter at any
 * moment. `available` = loose at the hub. `allocated` = inside a bundle.
 * `committed` = claimed against a request, in transit. Delivered leaves the row.
 *
 * NAMING RULE (§5): the word "held" is BANNED on this row.
 */
export interface HubStock {
  hubId: string;
  category: Category;
  size: Size;
  available: number;
  allocated: number;
  committed: number;
  version: number;
}

export interface Bundle {
  bundleId: string;
  hubId: string;
  city: string;
  /** Short human code printed for pickup verification, e.g. "B-4F2". */
  code: string;
  items: LineItem[];
  totalQty: number;
  status: BundleStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  claimedBy?: string;
  claimedByName?: string;
  claimedAt?: string;
  /**
   * Set on the smaller bundle that splitBundle carved off, naming the bundle
   * it came from. Provenance only: nothing branches on it. A hub manager
   * looking at B-9TT needs to know it is half of the B-4F2 they packed.
   */
  splitFrom?: string;
  /** [v2] holds */
  heldBy?: string;
  holdExpiresAt?: string;
}

export interface Shelter {
  shelterId: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  contact?: string;
  beds?: number;
}

export interface ShelterRequest {
  requestId: string;
  shelterId: string;
  city: string;
  items: LineItem[];
  requestedQty: number;
  committedQty: number;
  deliveredQty: number;
  priority: Priority;
  status: RequestStatus;
  /** Monotonic. Bumped by amendRequest. The claim transaction conditions on it. */
  version: number;
  neededBy: string;
  createdAt: string;
  updatedAt: string;
  /**
   * Written by amendRequest (§3.3). Optional because a request that has never
   * been edited carries none. The volunteer's Amendment Card and the shelter's
   * "Last change" line are both fed from here -- they were reading fields that
   * no layer declared, so they could never fill in.
   */
  amendmentDiff?: AmendmentDiffLine[];
  amendmentSummary?: string;
  amendmentMaterial?: boolean;
}

export interface Volunteer {
  volunteerId: string;
  name: string;
  phone?: string;
  vehicle?: string;
  capacityUnits?: number;
  active: boolean;
}

/** Stops are EMBEDDED (§5) — at most six, so no second read and no extra index. */
export interface RunStop {
  kind: 'PICKUP' | 'DROP';
  hubId?: string;
  shelterId?: string;
  address: string;
  lat: number;
  lng: number;
  arrivedAt?: string;
}

export interface Run {
  runId: string;
  volunteerId: string;
  status: RunStatus;
  hubId: string;
  shelterId: string;
  bundleId: string;
  requestId: string;
  stops: RunStop[];
  /** What the plan said at claim time. Reality wins over plan at delivery (§2.4). */
  snapshotItems: LineItem[];
  /** Which request version the volunteer agreed to (§3.3.4). */
  requestVersionSeen: number;
  /** When the bundle became theirs. Always set -- a run begins as CLAIMED. */
  claimedAt: string;
  /**
   * When they actually set off, stamped by startRun. Absent while CLAIMED: a
   * run that has not started has no start time, and inventing one at claim time
   * is how "how long has this van been out?" quietly became unanswerable.
   */
  startedAt?: string;
  deliveredAt?: string;
}

// ─── Ledger (§3.4) — append-only, the truth; stock counters are a cache ──────

export const LEDGER_EVENT_TYPES = [
  'INTAKE',
  'BUNDLE_CREATED',
  // splitBundle (W2b). A split moves NO stock: both halves are already
  // `allocated` at the hub, so the §5 invariant is untouched by construction.
  // The event exists so the hub can see WHY a bundle code it printed is
  // suddenly smaller, and so a ledger replay can reconstruct the lineage.
  'BUNDLE_SPLIT',
  'BUNDLE_CLAIMED',
  'RUN_STARTED',
  'DELIVERED',
  'VARIANCE',
  'REQUEST_CREATED',
  'REQUEST_AMENDED',
  'DELIVERED_AGAINST_STALE_PLAN',
  'BUNDLE_CANCELLED',
  'HOLD_EXPIRED', // [v2]
] as const;
export type LedgerEventType = (typeof LEDGER_EVENT_TYPES)[number];

export interface LedgerEvent {
  eventId: string;
  type: LedgerEventType;
  hubId: string;
  sku?: Sku;
  /** Signed. Sum over the ledger must equal the materialised counters. */
  delta?: number;
  actor: string;
  runId?: string;
  bundleId?: string;
  requestId?: string;
  at: string;
  reason?: string;
}

// ─── Operation payloads (§6) ────────────────────────────────────────────────

/** The core of the problem statement (§3.1 / W5). */
export interface ClaimBundleInput {
  bundleId: string;
  hubId: string;
  requestId: string;
  shelterId: string;
  volunteerId: string;
  /** Display name, so a loser reads "Claimed by Priya", not "V-RACER-01". */
  volunteerName?: string;
  qty: number;
  expectedBundleVersion: number;
  expectedRequestVersion: number;
  /** Client-generated. A retry on two bars of signal must not double-decrement. */
  idempotencyKey: string;
}

export interface ClaimBundleOutput {
  runId: string;
  bundleId: string;
  requestId: string;
  claimedAt: string;
  /** True when this response was replayed from the IDEM# row, not re-executed. */
  replayed: boolean;
}

/** An alternative offered to the volunteer who LOST the race (§2.7). */
export interface BundleAlternative {
  bundleId: string;
  hubId: string;
  hubName: string;
  code: string;
  items: LineItem[];
  totalQty: number;
  distanceKm: number;
  reason: string;
}

export interface AmendmentDiffLine {
  category: Category;
  size: Size;
  before: number;
  after: number;
  delta: number;
}

export interface AmendRequestOutput {
  requestId: string;
  version: number;
  diff: AmendmentDiffLine[];
}
