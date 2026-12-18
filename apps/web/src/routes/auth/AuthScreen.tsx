/**
 * apps/web/src/routes/auth/AuthScreen.tsx — OWNER: Shikhar (§9 item 4).
 *
 * The one entry screen. Ported from the Stitch export
 * (stitch_blanket_run_relief_app.zip -> code.html), token for token, with five
 * deliberate departures. Each is written up in docs/STITCH_NOTES.md:
 *
 *   1. "Phone Number or Email" -> "Email".  §11 says no SMS / OTP flows; a
 *      phone number cannot sign in to a Cognito email user pool, so the Stitch
 *      field invites a login that is guaranteed to fail.
 *   2. The role selector appears on SIGN UP only. On sign in the role comes
 *      from the Cognito `custom:role` attribute. Otherwise a volunteer could
 *      tap "Collection Center" and land in the hub console.
 *   3. A VERIFY step was added. Cognito emails a code on sign-up; the Stitch
 *      flow goes straight from "Continue" to the app, which cannot happen.
 *   4. "Forgot?" is wired to a real reset flow rather than being a dead link.
 *   5. The password rule is stated before it is enforced.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, BrandHeader, Button, Card, Input, Select, Banner, Tabs } from '@blanket-run/ui';
import { HUBS } from '@blanket-run/fixtures/hubs';
import { SHELTERS } from '@blanket-run/fixtures/shelters';
import type { Role } from '@blanket-run/domain';
import {
  BACKEND_READY,
  DEFAULT_ORG,
  HOME_FOR,
  PASSWORD_HINT,
  confirmSignUp,
  describeAuthError,
  finishPasswordReset,
  resendCode,
  signIn,
  signUp,
  startPasswordReset,
  type Session,
} from '../../session.js';
import heroImg from '../../assets/hero-relief-van.webp';
import iconVolunteer from '../../assets/role-volunteer.webp';
import iconShelter from '../../assets/role-shelter.webp';
import iconHub from '../../assets/role-hub.webp';

/**
 * The Stitch design calls the hub role "Collection Center"; packages/domain
 * calls it `hub`. The label is the design's, the value is the contract's.
 */
const ROLES: ReadonlyArray<{ value: Role; label: string; icon: string; orgLabel: string }> = [
  { value: 'volunteer', label: 'Volunteer', icon: iconVolunteer, orgLabel: 'Full Name' },
  { value: 'shelter', label: 'Shelter', icon: iconShelter, orgLabel: 'Shelter Name' },
  { value: 'hub', label: 'Collection Center', icon: iconHub, orgLabel: 'Center Name' },
];

/**
 * Sourced from the fixtures, NOT hand-listed, and split by role.
 *
 * The Stitch export offers one list of four collection centres, because the
 * export only ever draws the Collection Center role. Keeping that verbatim
 * caused two real faults:
 *
 *   1. A shelter signing up was given a HUB id (H-DWARKA-12) as its orgId, and
 *      ShelterConsole reads orgId as the shelterId — so it queried
 *      SHELTER#H-DWARKA-12, which does not exist, and the shelter saw an empty
 *      needs list with no error to explain it.
 *   2. Two of the four options (H-LAJPAT-2, H-SAKET) are not hubs that exist.
 *      Picking either produced an empty hub console.
 *
 * Reading the fixtures means a hub added by Kinjal appears here automatically
 * and an id that does not exist cannot be offered at all.
 */
const HUB_LOCATIONS = HUBS.map((h) => ({ value: h.hubId, label: h.address }));
const SHELTER_LOCATIONS = SHELTERS.map((s) => ({ value: s.shelterId, label: s.name }));

type Mode = 'signIn' | 'signUp' | 'verify' | 'forgot' | 'forgotVerify';

export default function AuthScreen({ onAuthenticated }: { onAuthenticated: (s: Session) => void }) {
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>('signIn');
  const [role, setRole] = useState<Role>('hub');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [orgId, setOrgId] = useState<string>(HUB_LOCATIONS[0]!.value);

  // Switching role must move orgId to that role's own list. Without this a
  // shelter keeps whatever hub was selected first and signs up pointing at it.
  useEffect(() => {
    if (role === 'shelter') setOrgId(SHELTER_LOCATIONS[0]!.value);
    else if (role === 'hub') setOrgId(HUB_LOCATIONS[0]!.value);
  }, [role]);
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeRole = ROLES.find((r) => r.value === role)!;
  const isSignUp = mode === 'signUp';

  // Hand the session UP before navigating. Navigating alone is not enough:
  // App reads the session once on mount, so the route guard would still see
  // null and send us right back here with the form cleared.
  const go = (session: Session) => {
    onAuthenticated(session);
    navigate(HOME_FOR[session.role], { replace: true });
  };

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(describeAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      switch (mode) {
        case 'signIn': {
          const session = await signIn(email, password, role);
          go(session);
          break;
        }
        case 'signUp': {
          const { needsConfirmation } = await signUp({
            email,
            password,
            role,
            displayName,
            orgId: role === 'volunteer' ? DEFAULT_ORG.volunteer : orgId,
          });
          if (needsConfirmation) {
            setNotice(`We emailed a code to ${email}.`);
            setMode('verify');
          } else {
            go(await signIn(email, password, role));
          }
          break;
        }
        case 'verify': {
          await confirmSignUp(email, code);
          go(await signIn(email, password, role));
          break;
        }
        case 'forgot': {
          await startPasswordReset(email);
          setNotice(`We emailed a reset code to ${email}.`);
          setMode('forgotVerify');
          break;
        }
        case 'forgotVerify': {
          await finishPasswordReset(email, code, password);
          setNotice('Password changed. Sign in with the new one.');
          setCode('');
          setMode('signIn');
          break;
        }
      }
    });
  };

  // ── Code-entry step, shared by sign-up verification and password reset ────
  if (mode === 'verify' || mode === 'forgotVerify') {
    return (
      <Screen>
        <Card as="main" className="p-gutter-lg flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">
              {mode === 'verify' ? 'Check your email' : 'Reset your password'}
            </h2>
            <p className="mt-1 font-body text-body-sm text-on-surface-muted">
              {notice ?? `We emailed a code to ${email}.`}
            </p>
          </div>

          {error && <Banner tone="error" title="That did not work">{error}</Banner>}

          <form className="flex flex-col gap-gutter-md" onSubmit={onSubmit}>
            <Input
              label="6-digit code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value.trim())}
              required
            />

            {mode === 'forgotVerify' && (
              <Input
                label="New password"
                name="new-password"
                type="password"
                autoComplete="new-password"
                hint={PASSWORD_HINT}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            )}

            <Button type="submit" full loading={busy}>
              {mode === 'verify' ? 'Verify and continue' : 'Set new password'}
            </Button>
          </form>

          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              className="px-0 py-1"
              onClick={() => void run(async () => {
                await resendCode(email);
                setNotice('Sent another code.');
              })}
            >
              Send a new code
            </Button>
            <Button type="button" variant="ghost" className="px-0 py-1" onClick={() => { setMode('signIn'); setError(null); }}>
              Back to sign in
            </Button>
          </div>
        </Card>
      </Screen>
    );
  }

  // ── Forgot-password: email only ───────────────────────────────────────────
  if (mode === 'forgot') {
    return (
      <Screen>
        <Card as="main" className="p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface">Forgot your password?</h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            Tell us the email on the account and we will send a reset code.
          </p>
          {error && <Banner tone="error" title="That did not work">{error}</Banner>}
          <form className="flex flex-col gap-gutter-md" onSubmit={onSubmit}>
            <Input
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.org"
              value={email}
              onChange={(e) => setEmail(e.target.value.trim())}
              required
            />
            <Button type="submit" full loading={busy}>Send reset code</Button>
          </form>
          <Button type="button" variant="ghost" className="px-0 py-1" onClick={() => { setMode('signIn'); setError(null); }}>
            Back to sign in
          </Button>
        </Card>
      </Screen>
    );
  }

  // ── Sign in / Sign up ─────────────────────────────────────────────────────
  return (
    <Screen>
      <div className="rounded-xl overflow-hidden border border-outline bg-surface shadow-sm">
        <img
          src={heroImg}
          alt="A volunteer carrying folded blankets beside a sunlit relief van"
          width={880}
          height={491}
          className="w-full h-36 object-cover"
        />
      </div>

      {/* Departure 2: the role selector is a SIGN-UP control. On sign in the
          role is whatever Cognito says it is, so offering a choice here would
          be a lie the router then ignores. In fixture mode there is no Cognito,
          so it stays — and says so. */}
      {(isSignUp || !BACKEND_READY) && (
        <section aria-labelledby="role-heading" className="flex flex-col gap-gutter-sm">
          <h2 id="role-heading" className="font-label text-label-sm text-on-surface-muted">
            {isSignUp ? 'Select your role' : 'Fixture mode — pick a console'}
          </h2>
          <div className="grid grid-cols-3 gap-gutter-sm items-stretch">
            {ROLES.map((r) => {
              const selected = r.value === role;
              return (
                <button
                  key={r.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setRole(r.value)}
                  className={[
                    'h-full rounded-lg p-gutter-md flex flex-col items-center justify-center gap-gutter-xs',
                    'text-center shadow-sm transition-colors duration-state-change ease-state-change',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    selected
                      ? 'bg-primary-container border-2 border-primary'
                      : 'bg-surface border border-outline hover:border-outline-strong',
                  ].join(' ')}
                >
                  <img src={r.icon} alt="" width={40} height={40} className="w-10 h-10 rounded-md object-cover" />
                  <span className={`font-label text-label-sm ${selected ? 'text-on-primary-container' : 'text-on-surface'}`}>
                    {r.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <Card as="main" className="p-gutter-lg flex flex-col gap-gutter-md">
        <Tabs
          label="Authentication mode"
          value={mode === 'signUp' ? 'signUp' : 'signIn'}
          onChange={(m) => { setMode(m); setError(null); }}
          tabs={[['signIn', 'Sign In'], ['signUp', 'Sign Up']] as const}
        />

        {notice && !error && <Banner tone="success" title={notice} />}
        {error && <Banner tone="error" title="That did not work">{error}</Banner>}

        <form className="flex flex-col gap-gutter-md" onSubmit={onSubmit}>
          {isSignUp && (
            <>
              <Input
                label={activeRole.orgLabel}
                name="display-name"
                placeholder={role === 'volunteer' ? 'e.g. Priya Sharma' : 'e.g. Dwarka Sector 12 Hub'}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
              {/* Departure: the location picker is meaningless for a volunteer,
                  who drives between all of them. Shown for hub and shelter only. */}
              {role !== 'volunteer' && (
                <Select
                  label={role === 'shelter' ? 'Which shelter' : 'Location'}
                  name="org-id"
                  options={role === 'shelter' ? SHELTER_LOCATIONS : HUB_LOCATIONS}
                  value={orgId}
                  onChange={(e) => setOrgId(e.target.value)}
                />
              )}
            </>
          )}

          {/* Departure 1: email, not "Phone Number or Email". */}
          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.org"
            value={email}
            onChange={(e) => setEmail(e.target.value.trim())}
            required
          />

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-on-surface">Password</span>
              {!isSignUp && (
                <button
                  type="button"
                  onClick={() => { setMode('forgot'); setError(null); }}
                  className="font-label text-label-sm text-on-primary-container hover:underline"
                >
                  Forgot?
                </button>
              )}
            </div>
            <Input
              label=""
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              placeholder="Enter your password"
              hint={isSignUp ? PASSWORD_HINT : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="text-on-surface-muted hover:text-on-surface font-label text-label-sm"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              }
            />
          </div>

          <Button type="submit" full loading={busy} className="mt-1">
            {isSignUp ? `Sign up as ${activeRole.label}` : 'Sign in'}
          </Button>
        </form>
      </Card>

      {!BACKEND_READY && (
        <Banner tone="warn" title="Fixture mode — no backend yet">
          <code>amplify_outputs.json</code> is missing, so nothing is talking to AWS. Screens render
          from <code>packages/fixtures</code>. Run <code>npx ampx sandbox</code> at the repo root for
          the real thing.
        </Banner>
      )}
    </Screen>
  );
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      footer={
        <p className="font-body text-body-sm text-on-surface-muted">
          Verified winter relief network • Delhi NCR
        </p>
      }
    >
      <BrandHeader />
      {children}
    </AppShell>
  );
}
