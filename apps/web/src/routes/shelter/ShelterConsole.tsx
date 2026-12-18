/**
 * apps/web/src/routes/shelter/ShelterConsole.tsx — OWNER: Parth (§9 item 2).
 *
 * Request composer and the shelter's own needs list, including the amendment
 * path that is the second graded requirement's other half: the shelter is the
 * one who changes the order, and this is where they do it.
 *
 * The amend form deliberately shows how much is already in a van. §2.4 says
 * reality wins over plan, and a shelter cutting an order below what a volunteer
 * is already carrying is not an edit — it is a phone call. The UI says so
 * before the server has to refuse it.
 */

import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Input, Select, StatusPill, Banner, cx } from '@blanket-run/ui';
import { CATEGORIES, SIZES, PRIORITIES, type LineItem, type Category, type Size } from '@blanket-run/domain';
import {
  listRequests, createRequest, amendRequest,
  type RequestView,
} from '../../api.js';
import type { Session } from '../../session.js';

const pretty = (s: string) => s.toLowerCase().replace(/_/g, ' ');
const skuOf = (c: string, s: string) => `${c}#${s}`;

const TONE: Record<string, 'available' | 'claimed' | 'delivered' | 'amended' | 'critical' | 'neutral'> = {
  OPEN: 'available', PARTIAL: 'claimed', AMENDED: 'amended', CLOSED: 'delivered', CANCELLED: 'neutral',
};

/** Shared by the composer and the amend form — same grid, same rules. */
function LineGrid({
  lines, setLines, floor,
}: {
  lines: Record<string, number>;
  setLines: (f: (p: Record<string, number>) => Record<string, number>) => void;
  floor?: number;
}) {
  const total = Object.values(lines).reduce((s, n) => s + n, 0);
  return (
    <>
      <div className="mt-3 space-y-2">
        {CATEGORIES.flatMap((c) =>
          SIZES.map((s) => {
            const k = skuOf(c, s);
            const v = lines[k] ?? 0;
            if (v === 0 && (lines['__showAll'] ?? 0) === 0 && !['BLANKET#ADULT', 'JACKET#ADULT', 'WARM_WEAR#ADULT'].includes(k)) {
              return null;
            }
            return (
              <div key={k} className="flex items-center justify-between gap-3">
                <span className="text-sm text-on-surface">
                  {pretty(c)} <span className="text-on-surface-muted">({pretty(s)})</span>
                </span>
                <input
                  type="number" min={0} value={v}
                  onChange={(e) => setLines((p) => ({ ...p, [k]: Math.max(0, Number(e.target.value) || 0) }))}
                  className="w-20 rounded-md border border-outline-strong px-2 py-1 text-right text-sm"
                  aria-label={`Quantity of ${pretty(c)} ${pretty(s)}`}
                />
              </div>
            );
          }),
        )}
      </div>
      {(lines['__showAll'] ?? 0) === 0 && (
        <button
          onClick={() => setLines((p) => ({ ...p, __showAll: 1 }))}
          className="mt-2 text-xs font-medium text-primary hover:underline"
        >
          Show every category and size
        </button>
      )}
      <p className="mt-3 text-sm text-on-surface-muted">
        Total <span className="font-semibold text-on-surface">{total}</span> units
        {typeof floor === 'number' && floor > 0 && (
          <span className={cx('ml-2', total < floor ? 'text-error' : 'text-on-surface-muted')}>
            · {floor} already in a van, so this cannot go below {floor}
          </span>
        )}
      </p>
    </>
  );
}

const toItems = (lines: Record<string, number>): LineItem[] =>
  Object.entries(lines)
    .filter(([k, q]) => k !== '__showAll' && q > 0)
    .map(([k, qty]) => {
      const [category, size] = k.split('#') as [Category, Size];
      return { category, size, qty };
    });

export function ShelterConsole({ session }: { session: Session }) {
  const shelterId = session.orgId;
  const [requests, setRequests] = useState<RequestView[]>([]);
  const [lines, setLines] = useState<Record<string, number>>({});
  const [priority, setPriority] = useState<string>('CRITICAL');
  const [neededBy, setNeededBy] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [amending, setAmending] = useState<RequestView | null>(null);
  const [amendLines, setAmendLines] = useState<Record<string, number>>({});

  const refresh = useCallback(async () => {
    setRequests(await listRequests(shelterId));
  }, [shelterId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const post = async () => {
    setBusy(true); setErr(null); setMsg(null);
    const res = await createRequest({
      shelterId,
      items: toItems(lines),
      priority,
      ...(neededBy ? { neededBy: new Date(neededBy).toISOString() } : {}),
      actor: session.displayName,
    });
    setBusy(false);
    if (res.ok) {
      setMsg(`${res.data.requestId} posted — ${res.data.requestedQty} units. Volunteers can see it now.`);
      setLines({}); setNeededBy('');
      void refresh();
    } else setErr(res.error.message);
  };

  const amend = async () => {
    if (!amending) return;
    setBusy(true); setErr(null); setMsg(null);
    const res = await amendRequest({
      shelterId,
      requestId: amending.requestId,
      items: toItems(amendLines),
      expectedVersion: amending.version,
      actor: session.displayName,
    });
    setBusy(false);
    if (res.ok) {
      setMsg(`${amending.requestId} amended to v${res.data.version}. ${res.data.summary}`);
      setAmending(null); setAmendLines({});
      void refresh();
    } else setErr(res.error.message);
  };

  return (
    <div className="space-y-4">
      {msg && <Banner tone="success" title="Done">{msg}</Banner>}
      {err && <Banner tone="error" title="Not saved">{err}</Banner>}

      {amending ? (
        <Card className="border-reroute-border bg-reroute-bg">
          <h3 className="font-semibold text-on-surface">Change {amending.requestId}</h3>
          <p className="mt-1 text-xs text-on-surface-muted">
            A volunteer may already be driving to this. They will see exactly what you changed.
          </p>
          <LineGrid
            lines={amendLines}
            setLines={setAmendLines}
            floor={amending.committedQty + amending.deliveredQty}
          />
          <div className="mt-4 flex gap-2">
            <Button loading={busy} onClick={() => void amend()}>Save the change</Button>
            <Button variant="secondary" onClick={() => { setAmending(null); setAmendLines({}); }}>Cancel</Button>
          </div>
        </Card>
      ) : (
        <Card>
          <h3 className="font-semibold text-on-surface">Post a need</h3>
          <LineGrid lines={lines} setLines={setLines} />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Select
              label="Priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              options={PRIORITIES.map((p) => ({ value: p, label: pretty(p) }))}
            />
            <Input
              label="Needed by"
              type="datetime-local"
              value={neededBy}
              onChange={(e) => setNeededBy(e.target.value)}
              hint="Leave blank if there is no deadline"
            />
          </div>
          <div className="mt-4">
            <Button full loading={busy} disabled={toItems(lines).length === 0} onClick={() => void post()}>
              Post to the board
            </Button>
          </div>
        </Card>
      )}

      <Card>
        <h3 className="font-semibold text-on-surface">Your needs</h3>
        {requests.length === 0 ? (
          <p className="mt-2 text-sm text-on-surface-muted">Nothing posted yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {requests.map((r) => {
              const outstanding = r.requestedQty - r.committedQty - r.deliveredQty;
              return (
                <li key={r.requestId} className="border-t border-outline pt-3 first:border-0 first:pt-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-on-surface">{r.requestId}</p>
                        <StatusPill tone={TONE[r.status] ?? 'neutral'}>{pretty(r.status)}</StatusPill>
                        {r.priority === 'CRITICAL' && <StatusPill tone="critical">critical</StatusPill>}
                      </div>
                      <p className="mt-1 text-sm text-on-surface">
                        {r.items.map((i) => `${i.qty} × ${pretty(i.category)} (${pretty(i.size)})`).join(', ')}
                      </p>
                      <p className="mt-1 text-xs text-on-surface-muted">
                        {r.deliveredQty > 0 && `${r.deliveredQty} delivered · `}
                        {r.committedQty > 0 && `${r.committedQty} on the way · `}
                        {outstanding > 0 ? `${outstanding} still needed` : 'fully covered'}
                        {` · v${r.version}`}
                      </p>
                      {r.amendmentSummary && (
                        <p className="mt-1 text-xs text-reroute-text">Last change: {r.amendmentSummary}</p>
                      )}
                    </div>
                    {r.status !== 'CLOSED' && r.status !== 'CANCELLED' && (
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setAmending(r);
                          setAmendLines({
                            ...Object.fromEntries(r.items.map((i) => [skuOf(i.category, i.size), i.qty])),
                            __showAll: 1,
                          });
                        }}
                      >
                        Change
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
