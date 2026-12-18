/**
 * packages/fixtures/index.ts — the loader. OWNER: Kinjal (§9 item 1).
 *
 * Scaffolded by Shikhar with --only= slicing already working, because §8 makes
 * this a decoupler: "a missing slice never blocks anyone". Kinjal owns the
 * realism and scripts/seed.ts + scripts/reset.ts.
 */
import { contentionItems } from './contention.js';
import { hubsItems } from './hubs.js';
import { sheltersItems } from './shelters.js';
import { volunteersItems } from './volunteers.js';
import { ledgerItems } from './ledger.js';

/**
 * Order matters when several slices are loaded together. `contention` is LAST
 * on purpose: it shares H-DWARKA-12 and S-NIZAMUDDIN with the hub and shelter
 * slices, and scripts/race.ts asserts exact counters on those rows. Dedup below
 * keeps the last writer, so the contention numbers always win and the race
 * harness cannot be broken by someone making the hub fixture more realistic.
 */
export const SLICES = {
  hubs: hubsItems,
  shelters: sheltersItems,
  volunteers: volunteersItems,
  ledger: ledgerItems,
  contention: contentionItems,
} as const;

export type SliceName = keyof typeof SLICES;

/** `--only=hubs,shelters` -> load(['hubs','shelters']). No arg loads everything. */
export function load(only?: readonly string[]): Array<Record<string, unknown>> {
  const names = (only?.length ? only : Object.keys(SLICES)) as SliceName[];
  const out: Array<Record<string, unknown>> = [];
  for (const n of names) {
    const slice = SLICES[n];
    if (!slice) throw new Error(`Unknown fixture slice "${n}". Known: ${Object.keys(SLICES).join(', ')}`);
    out.push(...slice());
  }

  // Four people write slices and two of them legitimately describe the same hub.
  // BatchWriteItem rejects a batch containing the same key twice outright, so
  // without this the whole seed fails with "Provided list of item keys contains
  // duplicates" and names neither the key nor the slice. Last writer wins; see
  // the ordering note on SLICES.
  const byKey = new Map<string, Record<string, unknown>>();
  for (const item of out) byKey.set(`${String(item['PK'])}|${String(item['SK'])}`, item);
  return [...byKey.values()];
}

export * from './contention.js';
