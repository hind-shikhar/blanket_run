import { useState, type FormEvent } from 'react';
import { Banner, Button, Card, Input, StatusPill, cx } from '@blanket-run/ui';
import {
  CATEGORIES,
  CONDITIONS,
  SIZES,
  type Category,
  type Condition,
  type Size,
} from '@blanket-run/domain';
import {
  confirmIncomingQueueItem,
  submitDonationIntake,
  type IncomingQueueItem,
} from './hubClient.js';

const CATEGORY_LABELS: Record<Category, string> = {
  BLANKET: 'Blankets',
  JACKET: 'Jackets',
  SLEEPING_BAG: 'Sleeping Bags',
  WARM_WEAR: 'Warm Wear',
};

const QUICK_QTYS = [5, 10, 25, 50] as const;

export function IntakeTab({
  hubId,
  actor,
  incoming,
  onMutated,
}: {
  hubId: string;
  actor: string;
  incoming: IncomingQueueItem[];
  onMutated: () => Promise<void>;
}) {
  const [category, setCategory] = useState<Category>('BLANKET');
  const [size, setSize] = useState<Size>('ADULT');
  const [condition, setCondition] = useState<Condition>('GOOD');
  const [qtyText, setQtyText] = useState('10');
  const [busy, setBusy] = useState(false);
  const [queueBusyId, setQueueBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warn' | 'error'; title: string; body: string } | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const qty = Number.parseInt(qtyText, 10);
    setBusy(true);
    setFeedback(null);
    try {
      const res = await submitDonationIntake({
        hubId,
        category,
        size,
        condition,
        qty,
        actor,
      });
      if (!res.ok) {
        setFeedback({
          tone: 'error',
          title: 'Could not log donation',
          body: res.error?.message ?? 'Check the quantity and try again.',
        });
        return;
      }
      const recycled = (res.data as { recycled?: boolean } | undefined)?.recycled;
      setFeedback(
        recycled
          ? {
              tone: 'warn',
              title: 'Routed to recycling bucket',
              body: `${qty} WORN ${CATEGORY_LABELS[category]} logged on the ledger without adding to dispatchable stock.`,
            }
          : {
              tone: 'success',
              title: 'Added to hub stock',
              body: `+${qty} ${size.toLowerCase()} ${CATEGORY_LABELS[category].toLowerCase()} (${condition}) recorded on STOCK# and LEDGER#.`,
            },
      );
      await onMutated();
    } finally {
      setBusy(false);
    }
  }

  async function onAcceptQueueItem(item: IncomingQueueItem) {
    setQueueBusyId(item.id);
    setFeedback(null);
    try {
      const res = await confirmIncomingQueueItem(item, actor);
      if (res.ok) {
        setFeedback({
          tone: 'success',
          title: item.kind === 'MIDWAY_RETURN' ? 'Return received to stock' : 'Incoming donation added',
          body: `+${item.qty} ${CATEGORY_LABELS[item.category]} from ${item.personName} added to available stock.`,
        });
        await onMutated();
      }
    } finally {
      setQueueBusyId(null);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-start">
      {/* Fast keypad intake (W1) */}
      <Card className="p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">Log Donation Intake</h2>
            <p className="font-body text-body-sm text-on-surface-muted">
              Fast counter entry — updates available stock and appends a ledger event.
            </p>
          </div>
          <StatusPill tone="available">W1</StatusPill>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-gutter-md">
          <fieldset className="flex flex-col gap-1.5">
            <legend className="font-label text-label-sm text-on-surface">Category</legend>
            <div className="grid grid-cols-2 gap-gutter-sm">
              {CATEGORIES.map((c) => {
                const active = c === category;
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategory(c)}
                    className={cx(
                      'px-3 py-2.5 rounded-lg border text-left font-label text-label-sm transition-colors duration-state-change ease-state-change',
                      active
                        ? 'bg-primary-container border-2 border-primary text-on-primary-container'
                        : 'bg-background border-outline text-on-surface hover:border-outline-strong',
                    )}
                  >
                    {CATEGORY_LABELS[c]}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-gutter-md">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="font-label text-label-sm text-on-surface">Size</legend>
              <div className="flex flex-wrap gap-1.5">
                {SIZES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={s === size}
                    onClick={() => setSize(s)}
                    className={cx(
                      'px-3 py-1.5 rounded-full border font-label text-label-sm transition-colors duration-state-change',
                      s === size
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface border-outline-strong text-on-surface-muted hover:text-on-surface',
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-1.5">
              <legend className="font-label text-label-sm text-on-surface">Condition</legend>
              <div className="flex flex-wrap gap-1.5">
                {CONDITIONS.map((cond) => (
                  <button
                    key={cond}
                    type="button"
                    aria-pressed={cond === condition}
                    onClick={() => setCondition(cond)}
                    className={cx(
                      'px-3 py-1.5 rounded-full border font-label text-label-sm transition-colors duration-state-change',
                      cond === condition
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface border-outline-strong text-on-surface-muted hover:text-on-surface',
                    )}
                  >
                    {cond}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>

          {condition === 'WORN' && (
            <Banner tone="warn" title="WORN items are not dispatchable">
              Logging WORN goods routes them to recycling and leaves shelter-ready stock unchanged.
            </Banner>
          )}

          <div className="flex flex-col gap-2">
            <Input
              label="Quantity"
              type="number"
              min={1}
              inputMode="numeric"
              value={qtyText}
              onChange={(e) => setQtyText(e.target.value)}
              className="tabular-nums"
              required
            />
            <div className="flex flex-wrap gap-2">
              {QUICK_QTYS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setQtyText(String(n))}
                  className="px-3 py-1 rounded-full bg-surface-muted border border-outline font-label text-label-sm text-on-primary-container tabular-nums hover:border-primary"
                >
                  +{n}
                </button>
              ))}
            </div>
          </div>

          {feedback && (
            <Banner tone={feedback.tone} title={feedback.title}>
              {feedback.body}
            </Banner>
          )}

          <Button type="submit" loading={busy} full>
            Confirm &amp; Add to Stock
          </Button>
        </form>
      </Card>

      {/* Incoming queue from Stitch collection_center_incoming */}
      <Card className="p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">Incoming Queue</h2>
            <p className="font-body text-body-sm text-on-surface-muted">
              Donor drop-offs and mid-route canceled returns arriving at this hub.
            </p>
          </div>
          <StatusPill tone="neutral">{incoming.length} arriving</StatusPill>
        </div>

        {incoming.length === 0 ? (
          <div className="rounded-lg bg-background border border-outline p-gutter-lg text-center">
            <p className="font-title text-title-md text-on-surface">No incoming arrivals right now</p>
            <p className="mt-1 font-body text-body-sm text-on-surface-muted">
              Walk-in donations can still be logged directly using the intake keypad.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-gutter-md">
            {incoming.map((item) => {
              const isReturn = item.kind === 'MIDWAY_RETURN';
              return (
                <li
                  key={item.id}
                  className={cx(
                    'rounded-lg border p-gutter-md flex flex-col gap-gutter-sm',
                    isReturn ? 'bg-reroute-bg border-reroute-border' : 'bg-background border-outline',
                  )}
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <StatusPill tone={isReturn ? 'amended' : 'available'}>
                      {isReturn
                        ? `Midway Return${item.sourceLabel ? ` • ${item.sourceLabel}` : ''}`
                        : 'New Donation'}
                    </StatusPill>
                    <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                      Arriving in {item.etaMinutes} mins
                    </span>
                  </div>

                  <div>
                    <p className="font-title text-title-md text-on-surface">{item.personName}</p>
                    <p className="font-body text-body-md text-on-surface tabular-nums">
                      {item.qty} {CATEGORY_LABELS[item.category]} ({item.size})
                    </p>
                    {item.note && (
                      <p className="mt-1 font-body text-body-sm text-on-surface-muted">{item.note}</p>
                    )}
                  </div>

                  <Button
                    type="button"
                    variant={isReturn ? 'secondary' : 'primary'}
                    loading={queueBusyId === item.id}
                    onClick={() => void onAcceptQueueItem(item)}
                    full
                  >
                    {isReturn ? 'Receive Return to Stock' : 'Confirm & Add to Stock'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
