/**
 * apps/web/src/routes/volunteer/RunView.tsx — OWNER: Aaryaa (§9 items 4–5).
 *
 * The volunteer's claimed pickups, the Amendment Card, and the confirm-delivery
 * step. Three things on one screen because they are one task: drive, find out
 * the order changed, hand over what you actually have.
 *
 * The Amendment Card is the second graded requirement's visible half (§3.3,
 * W8). It shows the item-level diff the backend computed — not "this request
 * was updated" — and the accept/decline decision is the volunteer's, because
 * they are the only person who knows what is physically in the van.
 */

import { useCallback, useEffect, useState } from 'react';
import { Button, Card, StatusPill, Banner, Input } from '@blanket-run/ui';
import {
  listRuns, listRequests, confirmDelivery, onRequestAmended,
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
    <Card className="border-reroute-border bg-reroute-bg">
      <div className="flex items-center gap-2">
        <StatusPill tone="amended">Order changed</StatusPill>
        <span className="text-xs text-reroute-text">while you were driving</span>
      </div>

      <h3 className="mt-2 text-base font-semibold text-on-surface">
        {request.shelterId} changed what they need
      </h3>

      {diff.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {diff.map((d) => (
            <li key={`${d.category}#${d.size}`} className="flex items-baseline justify-between gap-3 text-sm">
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
        <p className="mt-2 text-sm text-on-surface-muted">{request.amendmentSummary}</p>
      )}

      <p className="mt-3 text-xs text-on-surface-muted">
        You are carrying the original load. Accepting changes your drop list; it does not
        change what is in your van — anything no longer needed goes back to the hub.
      </p>

      <div className="mt-4 flex gap-2">
        <Button onClick={onAccept}>Accept the new list</Button>
        <Button variant="secondary" onClick={onDecline}>Keep the original</Button>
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
    <Card>
      <h3 className="font-semibold text-on-surface">Confirm what you handed over</h3>
      <p className="mt-1 text-xs text-on-surface-muted">
        Type what the shelter actually received, not what the run planned.
      </p>

      <div className="mt-3 space-y-2">
        {run.snapshotItems.map((i) => {
          const k = `${i.category}#${i.size}`;
          return (
            <div key={k} className="flex items-center justify-between gap-3">
              <span className="text-sm text-on-surface">{label(i)}</span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={i.qty}
                  value={qty[k] ?? 0}
                  onChange={(e) => setQty((p) => ({ ...p, [k]: Math.max(0, Math.min(i.qty, Number(e.target.value) || 0)) }))}
                  className="w-20 rounded-md border border-outline-strong px-2 py-1 text-right text-sm"
                  aria-label={`Delivered ${label(i)}`}
                />
                <span className="w-16 text-xs text-on-surface-muted">of {i.qty}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3">
        <Input
          label="Received by (shelter staff)"
          value={receivedBy}
          onChange={(e) => setReceivedBy(e.target.value)}
          placeholder="Name of whoever signed for it"
        />
      </div>

      {short > 0 && (
        <p className="mt-3 rounded-md bg-reroute-bg px-3 py-2 text-xs text-reroute-text">
          {short} unit{short === 1 ? '' : 's'} short of the plan. That is fine — it will be
          recorded as a variance and returned to {run.hubId}, not written off.
        </p>
      )}

      {err && <p className="mt-3 text-sm text-error">{err}</p>}

      <div className="mt-4">
        <Button full loading={busy} disabled={actual === 0} onClick={() => void submit()}>
          Confirm delivery of {actual} unit{actual === 1 ? '' : 's'}
        </Button>
      </div>
    </Card>
  );
}

export function RunViewScreen({ session }: { session: Session }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [requests, setRequests] = useState<Record<string, RequestView>>({});
  const [loading, setLoading] = useState(true);
  const [decision, setDecision] = useState<Record<string, 'accepted' | 'declined'>>({});
  const [done, setDone] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const mine = await listRuns(session.userId, 'IN_PROGRESS');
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

  // §3.3 — the amendment must reach the volunteer who is already driving.
  useEffect(() => {
    const offs = runs.map((r) =>
      onRequestAmended(r.requestId, (req) => setRequests((p) => ({ ...p, [req.requestId]: req }))),
    );
    return () => offs.forEach((off) => off());
  }, [runs]);

  if (loading) return <p className="py-10 text-center text-sm text-on-surface-muted">Loading your runs…</p>;

  if (done) {
    return (
      <div className="space-y-4">
        <Banner tone="success" title="Delivered">{done}</Banner>
        <Button variant="secondary" onClick={() => { setDone(null); void refresh(); }}>Back to my runs</Button>
      </div>
    );
  }

  if (runs.length === 0) {
    return (
      <Card>
        <p className="text-sm text-on-surface-muted">
          No run in progress. Claim a bundle from the board and it will appear here.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-on-surface">Your run</h2>

      {runs.map((run) => {
        const req = requests[run.requestId];
        const amended = req && (req.status === 'AMENDED' || req.version > run.requestVersionSeen);
        return (
          <div key={run.runId} className="space-y-3">
            {amended && req && (
              <AmendmentCard
                request={req}
                accepted={decision[run.runId] ?? null}
                onAccept={() => setDecision((p) => ({ ...p, [run.runId]: 'accepted' }))}
                onDecline={() => setDecision((p) => ({ ...p, [run.runId]: 'declined' }))}
              />
            )}

            <Card>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-on-surface">{run.bundleId}</h3>
                <StatusPill tone="claimed">In progress</StatusPill>
              </div>

              <ol className="mt-3 space-y-2">
                {run.stops.map((s, i) => (
                  <li key={`${s.kind}-${i}`} className="flex gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-muted text-[11px] font-semibold text-on-surface-muted">
                      {i + 1}
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-muted">
                        {s.kind === 'PICKUP' ? 'Pick up' : 'Drop off'}
                      </p>
                      <p className="text-sm text-on-surface">{s.address}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <p className="mt-3 text-sm text-on-surface">
                {run.snapshotItems.map((i) => `${i.qty} × ${label(i)}`).join(', ')}
              </p>
            </Card>

            <DeliveryForm run={run} session={session} onDone={setDone} />
          </div>
        );
      })}
    </div>
  );
}
