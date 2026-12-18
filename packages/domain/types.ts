/**
 * Hub & Inventory domain types (HUB#, STOCK#, LEDGER#, BUNDLE#).
 */

export type ItemCategory = 'BLANKET' | 'JACKET' | 'SLEEPING_BAG' | 'WARM_WEAR';
export type ItemSize = 'ADULT' | 'CHILD' | 'INFANT';
export type ItemCondition = 'NEW' | 'GOOD' | 'WORN';
export type SkuKey = `${ItemCategory}#${ItemSize}`;

export interface LineItem {
  category: ItemCategory;
  size: ItemSize;
  condition: ItemCondition;
  qty: number;
}

export interface Hub {
  hubId: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  hours: string;
  contact: string;
  capacity: number;
}

/** Per-SKU hub counters: available + allocated + committed + delivered === sum(INTAKE) */
export interface HubStock {
  hubId: string;
  category: ItemCategory;
  size: ItemSize;
  available: number;
  allocated: number;
  committed: number;
  version: number;
}

export type BundleStatus = 'AVAILABLE' | 'HELD' | 'CLAIMED' | 'DELIVERED' | 'CANCELLED';

export interface Bundle {
  bundleId: string;
  code: string;
  hubId: string;
  city: string;
  items: LineItem[];
  totalQty: number;
  status: BundleStatus;
  version: number;
  claimedBy?: string;
  claimedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type LedgerEventType =
  | 'INTAKE'
  | 'BUNDLE_CREATED'
  | 'BUNDLE_CLAIMED'
  | 'BUNDLE_CANCELLED'
  | 'HOLD_EXPIRED'
  | 'REQUEST_AMENDED'
  | 'MIDWAY_RETURN'
  | 'DELIVERY_CONFIRMED'
  | 'DELIVERED_AGAINST_STALE_PLAN'
  | 'VARIANCE';

export interface LedgerEvent {
  eventId: string;
  hubId: string;
  type: LedgerEventType;
  sku: SkuKey | string;
  delta: number;
  actor: string;
  runId?: string;
  reason: string;
  at: string;
}

/** Pending drop-off or mid-route return in Collection Center Incoming */
export interface IncomingDropoff {
  dropoffId: string;
  kind: 'NEW_DONATION' | 'MIDWAY_RETURN';
  hubId: string;
  donorOrVolunteerName: string;
  sourceLabel?: string;
  etaMinutes: number;
  items: LineItem[];
  reason?: string;
  status: 'INCOMING' | 'RECEIVED';
  createdAt: string;
}
