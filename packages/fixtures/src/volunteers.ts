/**
 * packages/fixtures/volunteers.ts — OWNER: Aaryaa.
 * Slice: volunteers and runs in every status (IN_PROGRESS / DELIVERED / CANCELLED).
 *
 * STUB. Scaffolded by Shikhar so the loader's --only= slicing works from hour
 * one; §8 is explicit that each owner writes their own slice, so this file is
 * yours. Return raw single-table items — use packages/domain's `key` and
 * `gsi1` builders, never a hand-written key string.
 *
 * STATE-COMPLETE, not just an initial state (§8 decoupler 2). Seed things that
 * are already mid-flight, or three people spend Day 2 manufacturing test data.
 */
export function volunteersItems(): Array<Record<string, unknown>> {
  return [];
}
