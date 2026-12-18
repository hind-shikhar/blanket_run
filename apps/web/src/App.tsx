/**
 * apps/web/src/App.tsx — OWNER: Shikhar (§9 item 4: auth / role routing).
 *
 * §0: "Cognito email auth + a `role` attribute and one entry screen." This is
 * that routing, and nothing more. The four Cognito groups with per-model
 * authorization rules are [v2].
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AppShell, BrandHeader, Button, Banner, StatusPill, Tabs } from '@blanket-run/ui';
import type { Role } from '@blanket-run/domain';
import AuthScreen from './routes/auth/AuthScreen.js';
import { currentSession, signOut, HOME_FOR, type Session } from './session.js';
import { HubConsole } from './routes/hub/HubConsole.js';
import { ShelterConsole } from './routes/shelter/ShelterConsole.js';
import { VolunteerBoard } from './routes/volunteer/VolunteerBoard.js';
import { RunViewScreen } from './routes/volunteer/RunView.js';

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
      <Route
        path="/hub/*"
        element={
          <Guard role="hub" session={session}>
            <Console role="hub" session={session}>
              {(s) => <HubConsole session={s} />}
            </Console>
          </Guard>
        }
      />
      <Route
        path="/shelter/*"
        element={
          <Guard role="shelter" session={session}>
            <Console role="shelter" session={session}>
              {(s) => <ShelterConsole session={s} />}
            </Console>
          </Guard>
        }
      />
      <Route
        path="/volunteer/*"
        element={
          <Guard role="volunteer" session={session}>
            <Console role="volunteer" session={session}>
              {(s) => <VolunteerTabs session={s} />}
            </Console>
          </Guard>
        }
      />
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

const CONSOLE_TITLE: Record<Role, string> = {
  hub: 'Hub console',
  shelter: 'Shelter console',
  volunteer: 'Volunteer',
};

/**
 * The chrome every console shares: brand header, live/fixture badge, sign out.
 * The volunteer gets a phone-width shell because they are holding a phone in a
 * van; the hub and shelter get the console width because they are at a desk
 * with a queue in front of them (§8, packages/ui AppShell).
 */
function Console({
  role, session, children,
}: {
  role: Role;
  session: Session | null;
  children: (s: Session) => ReactNode;
}) {
  const navigate = useNavigate();
  if (!session) return <Navigate to="/" replace />;

  return (
    <AppShell
      width={role === 'volunteer' ? 'phone' : 'console'}
      footer={
        <p className="font-body text-body-sm text-on-surface-muted">
          Verified winter relief network • Delhi NCR
        </p>
      }
    >
      <div className="flex items-start justify-between gap-gutter-md">
        <BrandHeader subtitle={`${CONSOLE_TITLE[role]} — ${session.displayName}`} />
        <div className="flex shrink-0 items-center gap-gutter-sm">
          <StatusPill tone={session.fixture ? 'amended' : 'available'}>
            {session.fixture ? 'fixture mode' : 'live'}
          </StatusPill>
          <Button
            variant="secondary"
            onClick={() => void signOut().then(() => navigate('/', { replace: true }))}
          >
            Sign out
          </Button>
        </div>
      </div>

      {session.fixture && (
        <Banner tone="info" title="Fixture mode">
          No backend is configured, so these screens are reading seeded fixtures. Writes will
          report <code>NOT_IMPLEMENTED</code> rather than fail silently.
        </Banner>
      )}

      <div className="mt-gutter-md">{children(session)}</div>
    </AppShell>
  );
}

/**
 * Board and run on one screen, switched not routed: a volunteer taps between
 * "what can I take" and "what am I carrying" constantly, and a route change
 * would drop the live subscription on the board every time.
 */
function VolunteerTabs({ session }: { session: Session }) {
  const [tab, setTab] = useState<'board' | 'run'>('board');
  return (
    <div className="flex flex-col gap-gutter-lg">
      <Tabs
        label="Volunteer sections"
        value={tab}
        onChange={setTab}
        tabs={[['board', 'Board'], ['run', 'My run']] as const}
      />

      {/* Both stay mounted: unmounting the board would tear down
          onBundleChanged and the volunteer would miss a bundle appearing. */}
      <div className={tab === 'board' ? '' : 'hidden'}>
        <VolunteerBoard session={session} />
      </div>
      <div className={tab === 'run' ? '' : 'hidden'}>
        <RunViewScreen session={session} />
      </div>
    </div>
  );
}
