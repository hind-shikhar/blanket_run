/**
 * packages/fixtures/volunteers.ts — OWNER: Aaryaa.
 * Slice: volunteers, and runs in every status.
 *
 * Written by Shikhar on 18 Dec; Aaryaa owns it from here.
 *
 * STATE-COMPLETE (§8 decoupler 2) — this is the slice that makes Aaryaa's four
 * screens buildable with no claim ever having happened: one CLAIMED run that has
 * not left the hub, so the start-run step renders; one IN_PROGRESS run to render
 * the run sheet; one DELIVERED run with a variance to render history honestly;
 * and an IN_PROGRESS run against the AMENDED request so the Amendment Card has
 * something real to show.
 */

import { key, type Category, type RunStop, type Size } from '@blanket-run/domain';
import { HUBS } from './hubs.js';
import { SHELTERS } from './shelters.js';

export const VOLUNTEERS = [
  { volunteerId: 'V-ANANYA', name: 'Ananya Rao', phone: '+91 99100 11223', vehicle: 'Hatchback', capacityUnits: 60, active: true },
  { volunteerId: 'V-IMRAN', name: 'Imran Qureshi', phone: '+91 99100 44556', vehicle: 'Tempo', capacityUnits: 220, active: true },
  { volunteerId: 'V-MEERA', name: 'Meera Joshi', phone: '+91 99100 77889', vehicle: 'Sedan', capacityUnits: 70, active: true },
  { volunteerId: 'V-TENZIN', name: 'Tenzin Dorjee', phone: '+91 99100 31415', vehicle: 'Bike', capacityUnits: 12, active: false },
] as const;

type Line = { category: Category; size: Size; qty: number };

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

/** The §2.4 rule: a run carries a COPY of the address, so a later edit at the
 *  hub or shelter cannot silently reroute a volunteer who is already driving. */
function stopsFor(hubId: string, shelterId: string): RunStop[] {
  const hub = HUBS.find((h) => h.hubId === hubId);
  const shelter = SHELTERS.find((x) => x.shelterId === shelterId);
  return [
    {
      kind: 'PICKUP',
      hubId,
      address: hub ? `${hub.name} — ${hub.address}` : hubId,
      lat: hub?.lat ?? 0,
      lng: hub?.lng ?? 0,
    },
    {
      kind: 'DROP',
      shelterId,
      address: shelter ? `${shelter.name} — ${shelter.address}` : shelterId,
      lat: shelter?.lat ?? 0,
      lng: shelter?.lng ?? 0,
    },
  ];
}

const RUNS: Array<{
  volunteerId: string; runId: string; status: 'CLAIMED' | 'IN_PROGRESS' | 'DELIVERED';
  hubId: string; shelterId: string; bundleId: string; requestId: string;
  snapshotItems: Line[]; requestVersionSeen: number; ageHours: number;
  deliveredItems?: Line[]; receivedBy?: string;
}> = [
  {
    // Claimed, still on the hub floor. The volunteer has not collected it, so
    // it has a claimedAt and no startedAt — startRun (W7) is the missing step.
    volunteerId: 'V-TENZIN', runId: 'R-RUN0000D4', status: 'CLAIMED',
    hubId: 'H-OKHLA-3', shelterId: 'S-SEELAMPUR', bundleId: 'B-3QP', requestId: 'R-SL-0005',
    snapshotItems: [{ category: 'WARM_WEAR', size: 'CHILD', qty: 12 }],
    requestVersionSeen: 1, ageHours: 0.2,
  },
  {
    volunteerId: 'V-ANANYA', runId: 'R-RUN0000A1', status: 'IN_PROGRESS',
    hubId: 'H-OKHLA-3', shelterId: 'S-SEELAMPUR', bundleId: 'B-5TD', requestId: 'R-SL-0005',
    snapshotItems: [{ category: 'BLANKET', size: 'ADULT', qty: 30 }],
    requestVersionSeen: 1, ageHours: 0.7,
  },
  {
    // Drives against the AMENDED request — this is what the Amendment Card is for.
    volunteerId: 'V-IMRAN', runId: 'R-RUN0000B2', status: 'IN_PROGRESS',
    hubId: 'H-DWARKA-12', shelterId: 'S-NIZAMUDDIN', bundleId: 'B-7K4', requestId: 'R-NZ-0006',
    snapshotItems: [{ category: 'BLANKET', size: 'ADULT', qty: 40 }],
    requestVersionSeen: 0, ageHours: 0.4,
  },
  {
    // Delivered short. §2.4 — the variance is the record, not an embarrassment.
    volunteerId: 'V-MEERA', runId: 'R-RUN0000C3', status: 'DELIVERED',
    hubId: 'H-NOIDA-62', shelterId: 'S-KAPASHERA', bundleId: 'B-OLD1', requestId: 'R-KP-0004',
    snapshotItems: [{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 20 }],
    deliveredItems: [{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 17 }],
    receivedBy: 'Shelter staff — R. Devi',
    requestVersionSeen: 0, ageHours: 20,
  },
];

export function volunteersItems(): Array<Record<string, unknown>> {
  const items: Array<Record<string, unknown>> = [];

  for (const v of VOLUNTEERS) {
    items.push({ ...key.volunteer(v.volunteerId), ...v, kind: 'VOLUNTEER' });
  }

  for (const r of RUNS) {
    const at = hoursAgo(r.ageHours);
    const plannedQty = r.snapshotItems.reduce((s, i) => s + i.qty, 0);
    const deliveredQty = r.deliveredItems?.reduce((s, i) => s + i.qty, 0);
    items.push({
      ...key.run(r.volunteerId, r.status, r.runId),
      runId: r.runId,
      volunteerId: r.volunteerId,
      status: r.status,
      hubId: r.hubId,
      shelterId: r.shelterId,
      bundleId: r.bundleId,
      requestId: r.requestId,
      // Stops are EMBEDDED, not a second item — §5 is why there is no runs index.
      // They must match RunStop, which is what claimBundle writes: an ADDRESS
      // copied at claim time, not an orgId to look up. The old {orgId,sequence}
      // shape rendered as a run sheet with two blank lines where the pickup and
      // drop addresses belong — a volunteer could not find either place.
      stops: stopsFor(r.hubId, r.shelterId),
      snapshotItems: r.snapshotItems,
      plannedQty,
      requestVersionSeen: r.requestVersionSeen,
      // A run that has not started has no start time. Stamping one anyway is
      // exactly the fiction startRun exists to remove.
      claimedAt: at,
      ...(r.status === 'CLAIMED' ? {} : { startedAt: at }),
      updatedAt: at,
      ...(r.deliveredItems
        ? {
            deliveredItems: r.deliveredItems,
            deliveredQty,
            variance: (deliveredQty ?? 0) - plannedQty,
            deliveredAt: hoursAgo(r.ageHours - 1),
            receivedBy: r.receivedBy,
          }
        : {}),
    });
  }

  return items;
}
