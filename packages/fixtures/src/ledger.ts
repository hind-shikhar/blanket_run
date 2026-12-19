/**
 * packages/fixtures/ledger.ts — OWNER: Kinjal.
 * Slice: ledger history, so the activity feed has something to render and
 * [v2]'s reconcileHub has history to replay (§3.4, §W9).
 *
 * Written by Shikhar on 18 Dec; Kinjal owns it from here.
 *
 * These events are deliberately NOT a reconstruction of the stock rows in
 * hubs.ts. Replaying them would not reproduce those balances, and pretending
 * otherwise would make the first drift report look correct for the wrong
 * reason. They are recent history for the feed — §16 keeps the always-free
 * footprint small, so v1 seeds a day, not a month.
 */

import { key } from '@blanket-run/domain';

/**
 * Ledger keys are `LEDGER#<hub>` / `<at>#<eventId>` — the `at` IS the sort key,
 * which is what makes access pattern 10 a time-ordered query with no index.
 * So a timestamp taken from `Date.now()` gave every `npm run seed` a NEW key
 * for the SAME event: seeding twice silently doubled the whole activity feed
 * (and React then warned about duplicate `eventId` keys, which is how it was
 * found). Anchoring to the start of the current UTC day makes the key
 * deterministic, so re-seeding upserts instead of appending. The cost is that
 * the feed reads a few hours older than `minutes` suggests; the benefit is that
 * `npm run seed` is idempotent, which is what it is documented to be.
 */
const dayStart = Date.UTC(
  new Date().getUTCFullYear(),
  new Date().getUTCMonth(),
  new Date().getUTCDate(),
);

const minutesAgo = (m: number) => new Date(dayStart - m * 60_000).toISOString();

const EVENTS: Array<{
  hubId: string; type: string; sku?: string; delta?: number;
  actor?: string; reason?: string; minutes: number; bundleId?: string; runId?: string;
}> = [
  { hubId: 'H-OKHLA-3', type: 'INTAKE', sku: 'JACKET#ADULT', delta: 60, actor: 'Rahul (hub)', reason: 'condition=NEW', minutes: 420 },
  { hubId: 'H-OKHLA-3', type: 'INTAKE', sku: 'BLANKET#ADULT', delta: 120, actor: 'Rahul (hub)', reason: 'condition=GOOD', minutes: 400 },
  { hubId: 'H-DWARKA-12', type: 'INTAKE', sku: 'BLANKET#ADULT', delta: 200, actor: 'Sunita (hub)', reason: 'condition=GOOD', minutes: 380 },
  { hubId: 'H-DWARKA-12', type: 'INTAKE_RECYCLE', sku: 'BLANKET#ADULT', delta: 35, actor: 'Sunita (hub)', reason: 'condition=WORN', minutes: 376 },
  { hubId: 'H-NOIDA-62', type: 'INTAKE', sku: 'WARM_WEAR#ADULT', delta: 210, actor: 'Harpreet (hub)', reason: 'condition=NEW', minutes: 350 },
  { hubId: 'H-OKHLA-3', type: 'BUNDLE_CREATED', bundleId: 'B-2M9', delta: 65, actor: 'Rahul (hub)', reason: '2 line(s), 65 units', minutes: 180 },
  { hubId: 'H-DWARKA-12', type: 'BUNDLE_CREATED', bundleId: 'B-7K4', delta: 60, actor: 'Sunita (hub)', reason: '1 line(s), 60 units', minutes: 540 },
  { hubId: 'H-NOIDA-62', type: 'DELIVERED', runId: 'R-RUN0000C3', delta: -17, actor: 'Shelter staff — R. Devi', reason: '17/20 delivered to S-KAPASHERA', minutes: 1140 },
  { hubId: 'H-NOIDA-62', type: 'VARIANCE', runId: 'R-RUN0000C3', delta: 3, actor: 'Shelter staff — R. Devi', reason: 'planned 20, delivered 17; 3 returned to available at H-NOIDA-62', minutes: 1140 },
  { hubId: 'H-OKHLA-3', type: 'CLAIMED', bundleId: 'B-5TD', delta: 30, actor: 'Ananya Rao', reason: 'claimed against R-SL-0005', minutes: 42 },
  // W7 — B-5TD was claimed AND collected; B-3QP was claimed and is still on the
  // floor. The hub can tell the two apart only because startRun writes this.
  { hubId: 'H-OKHLA-3', type: 'RUN_STARTED', runId: 'R-RUN0000A1', bundleId: 'B-5TD', actor: 'Ananya Rao', reason: 'V-ANANYA collected B-5TD and left for S-SEELAMPUR', minutes: 40 },
  { hubId: 'H-OKHLA-3', type: 'CLAIMED', bundleId: 'B-3QP', delta: 12, actor: 'Tenzin Dorjee', reason: 'claimed against R-SL-0005', minutes: 12 },
];

export function ledgerItems(): Array<Record<string, unknown>> {
  return EVENTS.map((e, i) => {
    const at = minutesAgo(e.minutes);
    const eventId = `SEED-${String(i).padStart(4, '0')}`;
    return {
      ...key.ledger(e.hubId, at, eventId),
      eventId, at, ...e,
    };
  });
}
