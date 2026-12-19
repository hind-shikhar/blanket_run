/**
 * apps/web/src/routes/volunteer/VolunteerBoard.tsx — OWNER: Aaryaa (§9 items 2–3).
 *
 * The board, the claim, and the lost-claim recovery UI.
 *
 * The recovery UI is the point. §3.1 step 2 says the loser must be told WHY,
 * WHO won, and WHAT TO DO INSTEAD — the backend already returns the winner's
 * name, the timestamp and three ranked alternatives, and a screen that renders
 * "something went wrong" throws all of that away. Losing a race is the common
 * case when ten volunteers watch one board; it is a normal outcome, not an
 * error, and it is drawn that way.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, StatusPill, Banner, cx } from '@blanket-run/ui';
import {
  listBoardBundles, listOpenNeeds, claimBundle, splitBundle, onClaimHappened,
  type BundleView, type RequestView, type BundleAlternativeView, type ApiError,
} from '../../api.js';
import type { LineItem } from '@blanket-run/domain';
import { splitTakeFor } from './split-plan.js';
import type { Session } from '../../session.js';

const CITY = 'DELHI_NCR';

const qtyLabel = (items: Array<{ category: string; size: string; qty: number }>) =>
  items.map((i) => `${i.qty} × ${i.category.toLowerCase().replace('_', ' ')} (${i.size.toLowerCase()})`).join(', ');

const ago = (iso: string) => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const h = Math.round(mins / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

/** What the volunteer sees when they lose. The whole reason §3.1 exists. */
function LostClaimCard({
  error, alternatives: rawAlternatives, onTakeInstead, onDismiss, busyId,
}: {
  error: ApiError;
  alternatives: BundleAlternativeView[];
  onTakeInstead: (alt: BundleAlternativeView) => void;
  onDismiss: () => void;
  busyId: string | null;
}) {
  // The recovery card is the ONE screen a volunteer sees at their worst
  // moment. It must never be the thing that crashes: a malformed alternatives
  // payload degrades to "no alternatives", it does not take the board down.
  const alternatives = Array.isArray(rawAlternatives) ? rawAlternatives : [];

  const ctx = (error.context ?? {}) as {
    claimedByName?: string; claimedBy?: string; claimedAt?: string;
    availableQty?: number; requestedQty?: number; actualVersion?: number;
  };

  const headline =
    error.code === 'ALREADY_CLAIMED'
      ? `${ctx.claimedByName ?? ctx.claimedBy ?? 'Another volunteer'} claimed this first`
      : error.code === 'REQUEST_CHANGED'
        ? 'The shelter changed this order'
        : error.code === 'INSUFFICIENT_STOCK'
          ? 'The hub no longer has this much'
          : error.code === 'STALE_VERSION'
            ? 'This listing was out of date'
            : 'That claim did not go through';

  return (
    <Card className="p-gutter-lg border-error-border bg-error-bg">
      <div className="flex items-start justify-between gap-gutter-md">
        <div>
          <h3 className="font-headline text-headline-md text-on-surface">{headline}</h3>
          <p className="mt-gutter-xs font-body text-body-sm text-on-surface-muted">
            {error.code === 'ALREADY_CLAIMED' && ctx.claimedAt
              ? `They tapped Claim ${ago(ctx.claimedAt)}. Nothing was taken from you — the bundle was simply gone.`
              : error.message}
          </p>
        </div>
        <button
          onClick={onDismiss}
          className="shrink-0 rounded-full px-gutter-sm py-gutter-xs font-body text-body-sm text-on-surface-muted hover:bg-surface"
          aria-label="Dismiss"
        >
          ✕
        </button>
      </div>

      {alternatives.length > 0 ? (
        <div className="mt-gutter-lg">
          <p className="font-label text-label-sm uppercase text-on-surface-muted">
            {alternatives.length === 1 ? 'Closest alternative' : `${alternatives.length} nearby alternatives`}
          </p>
          <ul className="mt-gutter-sm flex flex-col gap-gutter-sm">
            {alternatives.map((alt) => (
              <li
                key={alt.bundleId}
                className="flex items-center justify-between gap-gutter-md rounded-lg bg-surface px-gutter-md py-gutter-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-label text-label-lg text-on-surface">
                    {alt.bundleId} · {alt.totalQty} units
                  </p>
                  <p className="truncate font-body text-body-sm text-on-surface-muted">
                    {alt.reason ?? [alt.hubName ?? alt.hubId, alt.distanceLabel].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  loading={busyId === alt.bundleId}
                  onClick={() => onTakeInstead(alt)}
                >
                  Take this
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-gutter-md font-body text-body-sm text-on-surface-muted">
          Nothing else matches this need right now. The board updates live — the next
          bundle will appear here on its own.
        </p>
      )}
    </Card>
  );
}

export function VolunteerBoard({ session }: { session: Session }) {
  const [bundles, setBundles] = useState<BundleView[]>([]);
  const [needs, setNeeds] = useState<RequestView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [lost, setLost] = useState<{ error: ApiError; alternatives: BundleAlternativeView[] } | null>(null);
  const [won, setWon] = useState<{ runId: string; bundleId: string } | null>(null);
  const [live, setLive] = useState(false);

  const refresh = useCallback(async () => {
    const [b, n] = await Promise.all([listBoardBundles(CITY), listOpenNeeds(CITY)]);
    setBundles(b.filter((x) => x.status === 'AVAILABLE'));
    setNeeds(n);
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  // §W5.4 — a claimed bundle must leave this board within ~1s, for everyone.
  // The event carries the claim, not the bundle (the subscription is .for() the
  // claimBundle mutation), so drop the claimed one at once for an instant feel
  // and refetch to pick up anything else that moved.
  useEffect(() => {
    const off = onClaimHappened(
      CITY,
      (claimedBundleId) => {
        if (claimedBundleId) setBundles((prev) => prev.filter((x) => x.bundleId !== claimedBundleId));
        void refresh();
      },
      setLive,
    );
    return off;
  }, [refresh]);

  /**
   * A need is matched to a bundle by category coverage, then distance — §W4's
   * v1 matchList, computed here rather than in a Lambda because the board
   * already holds both lists and a round trip would add nothing.
   */
  const needFor = useMemo(
    () => (b: BundleView) =>
      needs.find((n) =>
        n.items.some((ni) => b.items.some((bi) => bi.category === ni.category && bi.size === ni.size)) &&
        n.requestedQty > n.committedQty + n.deliveredQty,
      ),
    [needs],
  );

  const doClaim = useCallback(
    async (b: { bundleId: string; hubId: string; version?: number }, need: RequestView, qty: number) => {
      setBusyId(b.bundleId);
      setLost(null);
      const res = await claimBundle({
        bundleId: b.bundleId,
        hubId: b.hubId,
        requestId: need.requestId,
        shelterId: need.shelterId,
        volunteerId: session.userId,
        volunteerName: session.displayName,
        qty,
        expectedBundleVersion: b.version ?? 0,
        expectedRequestVersion: need.version,
        // Derived, not random: a double-tap or a retry on a flaky connection
        // must not produce two runs (§3.1 idempotency gate).
        idempotencyKey: `${session.userId}:${b.bundleId}:${need.requestId}:${need.version}`,
      });
      setBusyId(null);

      if (res.ok) {
        setWon({ runId: res.data.runId, bundleId: b.bundleId });
        setBundles((prev) => prev.filter((x) => x.bundleId !== b.bundleId));
      } else {
        setLost({ error: res.error, alternatives: Array.isArray(res.alternatives) ? res.alternatives : [] });
      }
      void refresh();
    },
    [session, refresh],
  );

  /**
   * W2b — "this shelter needs 10 and the bundle is 25".
   *
   * Two calls, deliberately, and in this order. splitBundle is atomic on its
   * own: either the board gains a correctly-sized bundle or nothing changed.
   * The claim that follows is the ordinary claim, with the ordinary race
   * handling — so if another volunteer takes the new bundle in the gap, the
   * loser sees the usual recovery card rather than a special case nobody
   * tested. The split is never wasted either way: the carved-off bundle stays
   * on the board for whoever wants it.
   */
  const doSplitAndClaim = useCallback(
    async (b: BundleView, need: RequestView, take: LineItem[]) => {
      setBusyId(b.bundleId);
      setLost(null);
      const res = await splitBundle({
        bundleId: b.bundleId,
        hubId: b.hubId,
        items: take,
        actor: session.displayName,
      });
      if (!res.ok) {
        setBusyId(null);
        setLost({ error: res.error, alternatives: [] });
        void refresh();
        return;
      }
      setBusyId(null);
      // The carved-off bundle is brand new, so its version is 0.
      await doClaim({ bundleId: res.data.newBundleId, hubId: b.hubId, version: 0 }, need, res.data.takenQty);
    },
    [session, refresh, doClaim],
  );

  if (loading) {
    return <p className="py-gutter-xl text-center font-body text-body-sm text-on-surface-muted">Loading the board…</p>;
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <header className="flex items-baseline justify-between">
        <div>
          <h2 className="font-headline text-headline-lg text-on-surface">Available now</h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            {bundles.length} bundle{bundles.length === 1 ? '' : 's'} ready for pickup in Delhi NCR
          </p>
        </div>
        <span className={cx('font-label text-label-sm', live ? 'text-sage' : 'text-on-surface-muted')}>
          {live ? '● live' : '○ polling'}
        </span>
      </header>

      {won && (
        <Banner tone="success" title="Claimed — it is yours">
          {won.bundleId} is on your run sheet. Head to the hub and show the bundle code at the gate.
        </Banner>
      )}

      {lost && (
        <LostClaimCard
          error={lost.error}
          alternatives={lost.alternatives}
          busyId={busyId}
          onDismiss={() => setLost(null)}
          onTakeInstead={(alt) => {
            const need = needs.find((n) => n.requestId === (lost.error.context?.['requestId'] as string)) ?? needs[0];
            if (!need) return;
            // Whole bundle here too — the server derives the quantity from the
            // bundle and rejects a mismatch as STALE_VERSION.
            void doClaim(
              { bundleId: alt.bundleId, hubId: alt.hubId, version: alt.version ?? 0 },
              need,
              alt.totalQty,
            );
          }}
        />
      )}

      {bundles.length === 0 ? (
        <Card className="p-gutter-lg">
          <p className="font-body text-body-sm text-on-surface-muted">
            Nothing is claimable right now. This board updates by itself — leave it open.
          </p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-gutter-md">
          {bundles.map((b) => {
            const need = needFor(b);
            const headroom = need ? need.requestedQty - need.committedQty - need.deliveredQty : 0;
            // A bundle is still claimed WHOLE: the server commits the bundle's
            // own total and refuses anything else, so asking for
            // `min(totalQty, headroom)` would send a number it cannot honour.
            // What W2b changed is the answer when it does not fit. Instead of
            // a dead button, carve a correctly-sized bundle off first
            // (splitBundle) and claim THAT in full — see doSplitAndClaim.
            const qty = b.totalQty;
            const fits = !!need && headroom >= qty;
            // When the whole bundle will not fit, work out the part that would.
            const take = !fits && need ? splitTakeFor(b, need, headroom) : null;
            const takeQty = take ? take.reduce((n, li) => n + li.qty, 0) : 0;
            return (
              <Card as="li" key={b.bundleId} className="p-gutter-lg">
                <div className="flex items-start justify-between gap-gutter-md">
                  <div className="min-w-0">
                    <div className="flex items-center gap-gutter-sm">
                      <h3 className="font-title text-title-md text-on-surface">{b.bundleId}</h3>
                      <StatusPill tone="available">Available</StatusPill>
                    </div>
                    <p className="mt-gutter-xs font-body text-body-md text-on-surface">{qtyLabel(b.items)}</p>
                    <p className="mt-gutter-xs font-body text-body-sm text-on-surface-muted">
                      {b.hubId} · listed {ago(b.updatedAt)}
                      {b.splitFrom ? ` · split from ${b.splitFrom}` : ''}
                    </p>
                    {need && fits ? (
                      <p className="mt-gutter-sm font-body text-body-sm text-on-surface-muted">
                        Matches <span className="font-medium text-on-surface">{need.shelterId}</span>
                        {need.priority === 'CRITICAL' ? ' · critical' : ''} · needs {headroom} more
                      </p>
                    ) : need && take ? (
                      <p className="mt-gutter-sm font-body text-body-sm text-on-surface-muted">
                        <span className="font-medium text-on-surface">{need.shelterId}</span> needs only{' '}
                        {headroom} more, and this bundle is {qty}. Take {takeQty} and the rest
                        ({qty - takeQty}) stays at the hub for someone else.
                      </p>
                    ) : need ? (
                      <p className="mt-gutter-sm font-body text-body-sm text-on-surface-muted">
                        <span className="font-medium text-on-surface">{need.shelterId}</span> needs only{' '}
                        {headroom} more, and nothing in this bundle can be split off to match.
                      </p>
                    ) : (
                      <p className="mt-gutter-sm font-body text-body-sm text-on-surface-muted">No open need matches this bundle yet.</p>
                    )}
                  </div>
                  {need && !fits && take ? (
                    <Button
                      loading={busyId === b.bundleId}
                      onClick={() => void doSplitAndClaim(b, need, take)}
                    >
                      Take {takeQty}
                    </Button>
                  ) : (
                    <Button
                      loading={busyId === b.bundleId}
                      disabled={!fits}
                      onClick={() => need && void doClaim(b, need, qty)}
                    >
                      Claim
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </ul>
      )}
    </div>
  );
}
