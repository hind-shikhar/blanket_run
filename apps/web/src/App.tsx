/**
 * apps/web/src/App.tsx — OWNER: Shikhar (§9 item 4: auth / role routing).
 *
 * §0: "Cognito email auth + a `role` attribute and one entry screen." This is
 * that routing, and nothing more. The four Cognito groups with per-model
 * authorization rules are [v2].
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AppShell, BrandHeader, Button, Card, Banner, StatusPill } from '@blanket-run/ui';
import type { Role } from '@blanket-run/domain';
import AuthScreen from './routes/auth/AuthScreen.js';
import HubConsole from './routes/hub/HubConsole.js';
import { currentSession, signOut, HOME_FOR, type Session } from './session.js';

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    void currentSession().then(setSession);
  }, []);

  if (session === undefined) return <Splash />;

  return (
    <Routes>
      <Route
        path="/"
        element={session ? <Navigate to={HOME_FOR[session.role]} replace /> : <AuthScreen />}
      />
      <Route path="/hub/*" element={<Guard role="hub" session={session}>{session && <HubConsole session={session} />}</Guard>} />
      <Route path="/shelter/*" element={<Guard role="shelter" session={session}><ConsolePlaceholder owner="Parth" role="shelter" session={session} /></Guard>} />
      <Route path="/volunteer/*" element={<Guard role="volunteer" session={session}><ConsolePlaceholder owner="Aaryaa" role="volunteer" session={session} /></Guard>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/**
 * A shelter login must not land in the hub console by typing a URL. v1 enforces
 * this in the router against the Cognito role attribute; [v2] enforces it again
 * server-side with Cognito groups and per-model rules.
 */
function Guard({ role, session, children }: { role: Role; session: Session | null; children: ReactNode }) {
  if (!session) return <Navigate to="/" replace />;
  if (session.role !== role) return <Navigate to={HOME_FOR[session.role]} replace />;
  return <>{children}</>;
}

function Splash() {
  return (
    <AppShell>
      <BrandHeader subtitle="Loading your console…" />
    </AppShell>
  );
}

const CONSOLE_WORK: Record<Role, { title: string; items: string[] }> = {
  hub: {
    title: 'Hub console',
    items: [
      'Intake screen — fast keypad entry, category chips (W1)',
      'Stock board — per-category bars, low-stock and over-stock warnings (W2)',
      'Bundle builder + bundle codes (W2)',
      'Activity feed rendering LEDGER# events (§3.4)',
    ],
  },
  shelter: {
    title: 'Shelter console',
    items: [
      'Request composer — priority and neededBy (W3)',
      'Open-needs list (W3)',
      'Amend a request — version bump and item diff (W8) ★ graded',
      'matchList — category filter, distance sort (W4)',
    ],
  },
  volunteer: {
    title: 'Volunteer board',
    items: [
      'Available bundles + onBundleChanged (W5)',
      'Claim action + lost-claim recovery UI ★ graded',
      'Claimed pickups / run view (W7)',
      'Amendment Card — accept or keep original (W8) ★ graded',
      'Confirm-delivery screen, quantities only (W7)',
    ],
  },
};

/**
 * Placeholder, not a feature. It exists so the role routing (which IS
 * Shikhar's deliverable) is demonstrable end to end before Kinjal's, Parth's
 * and Aaryaa's screens land, and so each owner has a mounted route to build in.
 */
function ConsolePlaceholder({ owner, role, session }: { owner: string; role: Role; session: Session | null }) {
  const navigate = useNavigate();
  const work = CONSOLE_WORK[role];

  return (
    <AppShell width={role === 'volunteer' ? 'phone' : 'console'}>
      <BrandHeader subtitle={`Signed in as ${session?.displayName ?? 'you'}`} />

      <Card className="p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-start justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-lg text-on-surface">{work.title}</h2>
            <p className="mt-1 font-body text-body-sm text-on-surface-muted">
              Route is live and role-guarded. Screens belong to {owner} (§9).
            </p>
          </div>
          <StatusPill tone={session?.fixture ? 'amended' : 'available'}>
            {session?.fixture ? 'fixture mode' : 'live'}
          </StatusPill>
        </div>

        <ul className="flex flex-col gap-gutter-sm">
          {work.items.map((item) => (
            <li key={item} className="flex items-start gap-gutter-sm font-body text-body-md text-on-surface">
              <span aria-hidden="true" className="mt-1.5 w-1.5 h-1.5 rounded-full bg-outline-strong shrink-0" />
              {item}
            </li>
          ))}
        </ul>
      </Card>

      <Banner tone="info" title="What is wired already">
        Cognito email auth with the <code>custom:role</code> attribute, the frozen schema (§6), the
        single table at PROVISIONED 25/25, and <code>claimBundle</code> — the five-item conditional
        transaction. Prove the last one with <code>npm run race</code>.
      </Banner>

      <Button
        variant="secondary"
        onClick={() => void signOut().then(() => navigate('/', { replace: true }))}
      >
        Sign out
      </Button>
    </AppShell>
  );
}
