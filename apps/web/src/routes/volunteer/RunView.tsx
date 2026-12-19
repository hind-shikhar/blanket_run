/**
 * apps/web/src/routes/volunteer/RunView.tsx — OWNER: Aaryaa (§9 items 4–6).
 *
 * The volunteer's claimed pickups, the Amendment Card, and the confirm-delivery
 * step. Three things on one screen because they are one task: drive, find out
 * the order changed, hand over what you actually have.
 *
 * A run arrives here CLAIMED and leaves DELIVERED, and the screen shows exactly
 * one next action at each stage — collect it, then hand it over. The two are
 * never offered at once: a delivery form on a bundle still sitting at the hub
 * invites a volunteer to confirm goods they are not carrying.
 *
 * The Amendment Card is the second graded requirement's visible half (§3.3,
 * W8). It shows the item-level diff the backend computed — not "this request
 * was updated" — and the accept/decline decision is the volunteer's, because
 * they are the only person who knows what is physically in the van.
 */

import { useCallback, useEffect, useState } from 'react';
import { Button, Card, StatusPill, Banner, Input, Icon, QtyInput } from '@blanket-run/ui';
import {
  listRuns, listRequests, confirmDelivery, startRun, onRequestAmended,
  type RunView as Run, type RequestView,
} from '../../api.js';
import type { Session } from '../../session.js';
import type { LineItem } from '@blanket-run/domain';

const label = (i: { category: string; size: string }) =>
  `${i.category.toLowerCase().replace('_', ' ')} (${i.size.toLowerCase()})`;

/**
 * §3.3 — the volunteer is already driving and the order moved. They see exactly
 * what changed and decide. Declining is a real choice: the run they agreed to
 * is still a run, and forcing acceptance would strand cargo nobody wants.
 */
function AmendmentCard({
  request, onAccept, onDecline, accepted,
}: {
  request: RequestView;
  onAccept: () => void;
  onDecline: () => void;
  accepted: 'accepted' | 'declined' | null;
}) {
  const diff = (request.amendmentDiff ?? []) as Array<{
    category: string; size: string; before: number; after: number; delta: number;
  }>;

  if (accepted) {
    return (
      <Banner tone={accepted === 'accepted' ? 'success' : 'info'} title={
        accepted === 'accepted' ? 'Updated order accepted' : 'Carrying on with the original order'
      }>
        {accepted === 'accepted'
          ? 'Your drop list below now shows what the shelter asked for.'
          : 'Deliver what you are carrying. The shelter has been told you kept the original list.'}
      </Banner>
    );
  }

  return (
    <Card className="p-gutter-lg border-reroute-border bg-reroute-bg">
      <div className="flex items-center gap-gutter-sm">
        <StatusPill tone="amended">Order changed</StatusPill>
        <span className="font-body text-body-sm text-reroute-text">while you were driving</span>
      </div>

      <h3 className="mt-gutter-sm font-headline text-headline-md text-on-surface">
        {request.shelterId} changed what they need
      </h3>

      {diff.length > 0 ? (
        <ul className="mt-gutter-md flex flex-col gap-gutter-xs">
          {diff.map((d) => (
            <li key={`${d.category}#${d.size}`} className="flex items-baseline justify-between gap-gutter-md font-body text-body-md">
              <span className="text-on-surface">{label(d)}</span>
              <span className={d.delta < 0 ? 'font-semibold text-error' : 'font-semibold text-sage-text'}>
                {d.delta > 0 ? '+' : '−'}{Math.abs(d.delta)}
                <span className="ml-1 font-normal text-on-surface-muted">
                  ({d.before} → {d.after})
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-gutter-sm font-body text-body-sm text-on-surface-muted">{request.amendmentSummary}</p>
      )}

      <p className="mt-gutter-md font-body text-body-sm text-on-surface-muted">
        You are carrying the original load. Accepting changes your drop list; it does not
        change what is in your van — anything no longer needed goes back to the hub.
      </p>

      <div className="mt-gutter-lg flex gap-gutter-sm">
        <Button onClick={onAccept}>Accept the new list</Button>
        <Button variant="secondary" onClick={onDecline}>Keep the original</Button>
      </div>
    </Card>
  );
}

/**
 * §W7 — the pickup half. Until the volunteer says they have the bundle in the
 * van, nothing about this run is physically true except that it is theirs.
 */
function StartRunCard({ run, session, onStarted }: {
  run: Run;
  session: Session;
  onStarted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const go = async () => {
    setBusy(true);
    setErr(null);
    const res = await startRun({
      runId: run.runId,
      volunteerId: session.userId,
      actor: session.displayName,
    });
    setBusy(false);
    if (res.ok) onStarted();
    else setErr(res.error.message);
  };

  return (
    <Card className="p-gutter-lg">
      <h3 className="font-title text-title-md text-on-surface">Collect it from the hub</h3>
      <p className="mt-gutter-xs font-body text-body-sm text-on-surface-muted">
        Show the bundle code <span className="font-semibold text-on-surface">{run.bundleId}</span> at
        the gate. Tap below once it is in your vehicle — the hub needs to know the goods have
        actually gone, and the shelter is told you are on the way.
      </p>

      {err && <p className="mt-gutter-md font-body text-body-sm text-error">{err}</p>}

      <div className="mt-gutter-lg">
        <Button full loading={busy} onClick={() => void go()}>
          I have collected it — start the run
        </Button>
      </div>
    </Card>
  );
}

/** §W7.2 — actual quantities, pre-filled from the plan and editable. */
function DeliveryForm({
  run, onDone, session,
}: {
  run: Run;
  session: Session;
  onDone: (summary: string) => void;
}) {
  const [qty, setQty] = useState<Record<string, number>>(
    Object.fromEntries(run.snapshotItems.map((i) => [`${i.category}#${i.size}`, i.qty])),
  );
  const [receivedBy, setReceivedBy] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const planned = run.snapshotItems.reduce((s, i) => s + i.qty, 0);
  const actual = Object.values(qty).reduce((s, n) => s + n, 0);
  const short = planned - actual;

  const submit = async () => {
    setBusy(true);
    setErr(null);
    const deliveredItems: LineItem[] = run.snapshotItems
      .map((i) => ({ ...i, qty: qty[`${i.category}#${i.size}`] ?? 0 }))
      .filter((i) => i.qty > 0) as LineItem[];

    const res = await confirmDelivery({
      runId: run.runId,
      volunteerId: session.userId,
      shelterId: run.shelterId,
      requestId: run.requestId,
      hubId: run.hubId,
      deliveredItems,
      ...(receivedBy ? { receivedBy } : {}),
    });
    setBusy(false);
    if (res.ok) {
      onDone(
        res.data.variance === 0
          ? `All ${res.data.deliveredQty} units delivered.`
          : `${res.data.deliveredQty} of ${planned} delivered. ${res.data.returnedToAvailable} went back to the hub.`,
      );
    } else {
      setErr(res.error.message);
    }
  };

  return (
    <Card className="p-gutter-lg">
      <h3 className="font-title text-title-md text-on-surface">Confirm what you handed over</h3>
      <p className="mt-gutter-xs font-body text-body-sm text-on-surface-muted">
        Type what the shelter actually received, not what the run planned.
      </p>

      <div className="mt-gutter-md flex flex-col gap-gutter-sm">
        {run.snapshotItems.map((i) => {
          const k = `${i.category}#${i.size}`;
          return (
            <div key={k} className="flex items-center justify-between gap-gutter-md">
              <span className="font-body text-body-md text-on-surface">{label(i)}</span>
              <div className="flex items-center gap-gutter-sm">
                <QtyInput
                  value={qty[k] ?? 0}
                  max={i.qty}
                  onChange={(n) => setQty((p) => ({ ...p, [k]: n }))}
                  label={`Delivered ${label(i)}`}
                />
                <span className="w-16 font-body text-body-sm text-on-surface-muted">of {i.qty}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-gutter-md">
        <Input
          label="Received by (shelter staff)"
          value={receivedBy}
          onChange={(e) => setReceivedBy(e.target.value)}
          placeholder="Name of whoever signed for it"
        />
      </div>

      {short > 0 && (
        <p className="mt-gutter-md rounded-md bg-reroute-bg px-gutter-md py-gutter-sm font-body text-body-sm text-reroute-text">
          {short} unit{short === 1 ? '' : 's'} short of the plan. That is fine — it will be
          recorded as a variance and returned to {run.hubId}, not written off.
        </p>
      )}

      {err && <p className="mt-gutter-md font-body text-body-sm text-error">{err}</p>}

      <div className="mt-gutter-lg">
        <Button full loading={busy} disabled={actual === 0} onClick={() => void submit()}>
          Confirm delivery of {actual} unit{actual === 1 ? '' : 's'}
        </Button>
      </div>
    </Card>
  );
}

export function RunViewScreen({ session, active = true }: { session: Session; active?: boolean }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [requests, setRequests] = useState<Record<string, RequestView>>({});
  const [loading, setLoading] = useState(true);
  const [decision, setDecision] = useState<Record<string, 'accepted' | 'declined'>>({});
  const [done, setDone] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    // Both live statuses, not just IN_PROGRESS: a run the volunteer has claimed
    // but not yet collected belongs on this screen more than anywhere else --
    // it is the thing they are about to do. Asking for RUN#IN_PROGRESS alone
    // would show "no run" to someone who has just claimed a bundle.
    const all = await listRuns(session.userId);
    const mine = all.filter((r) => r.status === 'CLAIMED' || r.status === 'IN_PROGRESS');
    setRuns(mine);
    const byId: Record<string, RequestView> = {};
    await Promise.all(
      [...new Set(mine.map((r) => r.shelterId))].map(async (s) => {
        for (const req of await listRequests(s)) byId[req.requestId] = req;
      }),
    );
    setRequests(byId);
    setLoading(false);
  }, [session.userId]);

  useEffect(() => { void refresh(); }, [refresh]);

  /**
   * Read again whenever this screen becomes the visible one.
   *
   * App.tsx keeps both volunteer tabs mounted so the board's onBundleChanged
   * subscription survives a tab switch. The cost is that the load above runs
   * at sign-in, when the volunteer has claimed nothing — and a one-shot effect
   * never runs again. The volunteer then claims a bundle, reads "it is on your
   * run sheet", taps "My run", and is told they have no run at all; only a
   * reload fixed it. It also meant `runs` stayed empty, so the
   * onRequestAmended subscription below was never established and a mid-route
   * amendment could not reach them either — §3.3's whole point.
   */
  useEffect(() => { if (active) void refresh(); }, [active, refresh]);

  // §3.3 — the amendment must reach the volunteer who is already driving.
  useEffect(() => {
    const offs = runs.map((r) =>
      onRequestAmended(r.requestId, () => { void refresh(); }),
    );
    return () => offs.forEach((off) => off());
  }, [runs, refresh]);

  if (loading) return <p className="py-gutter-xl text-center font-body text-body-sm text-on-surface-muted">Loading your runs…</p>;

  if (done) {
    return (
      <div className="flex flex-col gap-gutter-lg">
        <Banner tone="success" title="Delivered">{done}</Banner>
        <Button variant="secondary" onClick={() => { setDone(null); void refresh(); }}>Back to my runs</Button>
      </div>
    );
  }

  if (runs.length === 0) {
    return (
      <Card className="p-gutter-lg">
        <p className="font-body text-body-sm text-on-surface-muted">
          No active run. Claim a bundle from the board and it will appear here.
        </p>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <h2 className="font-headline text-headline-lg text-on-surface">Your run</h2>

      {runs.map((run) => {
        const req = requests[run.requestId];
        const amended = req && (req.status === 'AMENDED' || req.version > run.requestVersionSeen);
        const onTheRoad = run.status === 'IN_PROGRESS';
        return (
          <div key={run.runId} className="flex flex-col gap-gutter-md">
            {amended && req && (
              <AmendmentCard
                request={req}
                accepted={decision[run.runId] ?? null}
                onAccept={() => setDecision((p) => ({ ...p, [run.runId]: 'accepted' }))}
                onDecline={() => setDecision((p) => ({ ...p, [run.runId]: 'declined' }))}
              />
            )}

            <Card className="p-gutter-lg">
              <div className="flex items-center justify-between gap-gutter-sm">
                <h3 className="font-title text-title-md text-on-surface">{run.bundleId}</h3>
                <StatusPill tone="claimed">{onTheRoad ? 'On the road' : 'Claimed — not collected'}</StatusPill>
              </div>

              <ol className="mt-gutter-md flex flex-col gap-gutter-sm">
                {run.stops.map((s, i) => (
                  <li key={`${s.kind}-${i}`} className="flex gap-gutter-md">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-muted text-on-surface-muted">
                      <Icon name={s.kind === 'PICKUP' ? 'inventory_2' : 'home_work'} size={16} />
                    </span>
                    <div>
                      <p className="font-label text-label-sm uppercase text-on-surface-muted">
                        {s.kind === 'PICKUP' ? 'Pick up' : 'Drop off'}
                      </p>
                      <p className="font-body text-body-md text-on-surface">{s.address}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <p className="mt-gutter-md font-body text-body-md text-on-surface">
                {run.snapshotItems.map((i) => `${i.qty} × ${label(i)}`).join(', ')}
              </p>
            </Card>

            {onTheRoad ? (
              <DeliveryForm run={run} session={session} onDone={setDone} />
            ) : (
              <StartRunCard run={run} session={session} onStarted={() => void refresh()} />
            )}
          </div>
        );
      })}
    </div>
  );
}
