import type { Bundle, Hub, HubStock, LedgerEvent } from '../domain/types';

export type DdbItem = Record<string, unknown> & {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
};

export function hubToItem(hub: Hub): DdbItem {
  return {
    PK: `HUB#${hub.hubId}`,
    SK: 'META',
    entityType: 'Hub',
    ...hub,
  };
}

export function stockToItem(stock: HubStock): DdbItem {
  return {
    PK: `HUB#${stock.hubId}`,
    SK: `STOCK#${stock.category}#${stock.size}`,
    entityType: 'HubStock',
    ...stock,
  };
}

export function bundleToItem(bundle: Bundle): DdbItem {
  const primaryCategory = bundle.items[0]?.category ?? 'BLANKET';
  const item: DdbItem = {
    PK: `HUB#${bundle.hubId}`,
    SK: `BUNDLE#${bundle.bundleId}`,
    entityType: 'Bundle',
    ...bundle,
  };
  if (bundle.status === 'AVAILABLE') {
    item.GSI1PK = `STATUS#AVAILABLE#${bundle.city}`;
    item.GSI1SK = `${primaryCategory}#${bundle.updatedAt}`;
  }
  return item;
}

export function ledgerToItem(evt: LedgerEvent): DdbItem {
  return {
    PK: `LEDGER#${evt.hubId}`,
    SK: `${evt.at}#${evt.eventId}`,
    entityType: 'LedgerEvent',
    ...evt,
  };
}

/** Generic mapper for Parth's `shelters.ts` slice once merged */
export function shelterToItem(shelter: Record<string, unknown> & { shelterId: string }): DdbItem {
  return {
    PK: `SHELTER#${shelter.shelterId}`,
    SK: 'META',
    entityType: 'Shelter',
    ...shelter,
  };
}

/** Generic mapper for Parth's `shelters.ts` requests once merged */
export function requestToItem(
  req: Record<string, unknown> & {
    requestId: string;
    shelterId: string;
    city: string;
    status: string;
    priority: string;
    neededBy: string;
  }
): DdbItem {
  const item: DdbItem = {
    PK: `SHELTER#${req.shelterId}`,
    SK: `REQ#${req.requestId}`,
    entityType: 'ShelterRequest',
    ...req,
  };
  if (req.status === 'OPEN' || req.status === 'PARTIAL') {
    item.GSI1PK = `STATUS#OPEN#${req.city}`;
    item.GSI1SK = `${req.priority}#${req.neededBy}`;
  }
  return item;
}

/** Generic mapper for Aaryaa's `volunteers.ts` slice once merged */
export function volunteerToItem(vol: Record<string, unknown> & { volunteerId: string }): DdbItem {
  return {
    PK: `VOL#${vol.volunteerId}`,
    SK: 'META',
    entityType: 'Volunteer',
    ...vol,
  };
}

/** Generic mapper for Aaryaa's `volunteers.ts` runs once merged */
export function runToItem(
  run: Record<string, unknown> & {
    runId: string;
    volunteerId: string;
    status: string;
  }
): DdbItem {
  return {
    PK: `VOL#${run.volunteerId}`,
    SK: `RUN#${run.status}#${run.runId}`,
    entityType: 'Run',
    ...run,
  };
}

export interface InvariantViolation {
  hubId: string;
  sku: string;
  available: number;
  allocated: number;
  committed: number;
  delivered: number;
  totalAccounted: number;
  intakeSum: number;
}

export interface InvariantReport {
  ok: boolean;
  checkedSkus: number;
  violations: InvariantViolation[];
}

/**
 * Verifies the §5 stock invariant for every SKU at every hub:
 *   available + allocated + committed + delivered === sum(INTAKE events)
 */
export function verifyStockInvariant(
  stock: HubStock[],
  bundles: Bundle[],
  ledger: LedgerEvent[]
): InvariantReport {
  const intakeByKey = new Map<string, number>();
  const deliveredByKey = new Map<string, number>();

  for (const evt of ledger) {
    const key = `${evt.hubId}::${evt.sku}`;
    if (evt.type === 'INTAKE') {
      intakeByKey.set(key, (intakeByKey.get(key) ?? 0) + evt.delta);
    } else if (evt.type === 'DELIVERY_CONFIRMED') {
      deliveredByKey.set(key, (deliveredByKey.get(key) ?? 0) + Math.abs(evt.delta));
    }
  }

  const bundleDeliveredByKey = new Map<string, number>();
  for (const b of bundles) {
    if (b.status !== 'DELIVERED') continue;
    for (const line of b.items) {
      const key = `${b.hubId}::${line.category}#${line.size}`;
      bundleDeliveredByKey.set(key, (bundleDeliveredByKey.get(key) ?? 0) + line.qty);
    }
  }

  const stockByKey = new Map<string, HubStock>();
  for (const s of stock) {
    stockByKey.set(`${s.hubId}::${s.category}#${s.size}`, s);
  }

  const allKeys = new Set<string>([
    ...stockByKey.keys(),
    ...intakeByKey.keys(),
    ...deliveredByKey.keys(),
  ]);

  const violations: InvariantViolation[] = [];
  for (const key of allKeys) {
    const [hubId, sku] = key.split('::');
    const row = stockByKey.get(key);
    const available = row?.available ?? 0;
    const allocated = row?.allocated ?? 0;
    const committed = row?.committed ?? 0;
    const delivered = deliveredByKey.get(key) ?? bundleDeliveredByKey.get(key) ?? 0;
    const totalAccounted = available + allocated + committed + delivered;
    const intakeSum = intakeByKey.get(key) ?? 0;

    if (totalAccounted !== intakeSum) {
      violations.push({
        hubId,
        sku,
        available,
        allocated,
        committed,
        delivered,
        totalAccounted,
        intakeSum,
      });
    }
  }

  return {
    ok: violations.length === 0,
    checkedSkus: allKeys.size,
    violations,
  };
}
