/**
 * apps/web/src/session.ts — OWNER: Shikhar (§9 item 4).
 *
 * One entry screen, routed by the Cognito `custom:role` attribute (§0: the four
 * Cognito GROUPS with per-model authorization are [v2]; v1 authorizes by role
 * attribute, which is enough for one trusted team).
 *
 * FIXTURE MODE: when amplify_outputs.json is absent the backend does not exist
 * yet, so sign-in is simulated locally. This is what keeps four people building
 * screens while the sandbox is down — it is not a security boundary, and it is
 * impossible to enter once a real backend is configured.
 */
import { Amplify } from 'aws-amplify';
import {
  signIn as amplifySignIn,
  signUp as amplifySignUp,
  confirmSignUp as amplifyConfirmSignUp,
  resendSignUpCode,
  resetPassword,
  confirmResetPassword,
  signOut as amplifySignOut,
  fetchUserAttributes,
  getCurrentUser,
} from 'aws-amplify/auth';
import type { Role } from '@blanket-run/domain';

export const BACKEND_READY = __AMPLIFY_OUTPUTS__ !== null;

if (BACKEND_READY) {
  Amplify.configure(__AMPLIFY_OUTPUTS__ as Parameters<typeof Amplify.configure>[0]);
}

export interface Session {
  userId: string;
  email: string;
  role: Role;
  orgId: string;
  displayName: string;
  fixture: boolean;
}

const FIXTURE_KEY = 'blanket-run.fixture-session';

export const DEFAULT_ORG: Record<Role, string> = {
  hub: 'H-DWARKA-12',
  shelter: 'S-NIZAMUDDIN',
  volunteer: 'V-RACER-01',
};

/** Where each role lands after the one entry screen. */
export const HOME_FOR: Record<Role, string> = {
  hub: '/hub',
  shelter: '/shelter',
  volunteer: '/volunteer',
};

export async function currentSession(): Promise<Session | null> {
  if (!BACKEND_READY) {
    const raw = localStorage.getItem(FIXTURE_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  }

  try {
    const user = await getCurrentUser();
    const attrs = await fetchUserAttributes();
    return {
      userId: user.userId,
      email: attrs.email ?? '',
      role: (attrs['custom:role'] as Role) ?? 'volunteer',
      orgId: attrs['custom:orgId'] ?? '',
      displayName: attrs.preferred_username ?? attrs.email ?? 'there',
      fixture: false,
    };
  } catch {
    return null;
  }
}

export interface SignUpFields {
  email: string;
  password: string;
  role: Role;
  displayName: string;
  orgId: string;
}

/** Returns true when Cognito wants an emailed code before the account is usable. */
export async function signUp(f: SignUpFields): Promise<{ needsConfirmation: boolean }> {
  if (!BACKEND_READY) {
    saveFixture({ ...f, userId: `fixture-${f.role}` });
    return { needsConfirmation: false };
  }

  const res = await amplifySignUp({
    username: f.email,
    password: f.password,
    options: {
      userAttributes: {
        email: f.email,
        preferred_username: f.displayName,
        'custom:role': f.role,
        'custom:orgId': f.orgId,
      },
    },
  });

  return { needsConfirmation: res.nextStep.signUpStep === 'CONFIRM_SIGN_UP' };
}

export async function confirmSignUp(email: string, code: string): Promise<void> {
  if (!BACKEND_READY) return;
  await amplifyConfirmSignUp({ username: email, confirmationCode: code });
}

export async function resendCode(email: string): Promise<void> {
  if (!BACKEND_READY) return;
  await resendSignUpCode({ username: email });
}

export async function signIn(email: string, password: string, fixtureRole?: Role): Promise<Session> {
  if (!BACKEND_READY) {
    const role = fixtureRole ?? 'volunteer';
    saveFixture({
      email,
      role,
      displayName: email.split('@')[0] ?? 'there',
      orgId: DEFAULT_ORG[role],
      userId: `fixture-${role}`,
    });
    return (await currentSession())!;
  }

  await amplifySignIn({ username: email, password });
  const s = await currentSession();
  if (!s) throw new Error('Signed in, but no session could be read.');
  return s;
}

export async function startPasswordReset(email: string): Promise<void> {
  if (!BACKEND_READY) throw new Error('Password reset needs the real backend.');
  await resetPassword({ username: email });
}

export async function finishPasswordReset(email: string, code: string, password: string): Promise<void> {
  if (!BACKEND_READY) return;
  await confirmResetPassword({ username: email, confirmationCode: code, newPassword: password });
}

export async function signOut(): Promise<void> {
  localStorage.removeItem(FIXTURE_KEY);
  if (BACKEND_READY) await amplifySignOut();
}

function saveFixture(f: { email: string; role: Role; displayName: string; orgId: string; userId: string }) {
  const s: Session = { ...f, fixture: true };
  localStorage.setItem(FIXTURE_KEY, JSON.stringify(s));
}

/**
 * Cognito's default password policy. Shown up front — the Stitch export has no
 * hint, so a volunteer discovers the rule by being rejected (STITCH_NOTES #8).
 */
// Must match the Cognito pool policy exactly (verified against
// ap-south-1 describe-user-pool: min 8, upper, lower, number, symbol).
// A hint that understates the policy is worse than no hint — the volunteer
// types something it allows, Cognito rejects it, and nothing explains why.
export const PASSWORD_HINT =
  'At least 8 characters, with an upper and a lower case letter, a number and a symbol.';

export function describeAuthError(err: unknown): string {
  const e = err as { name?: string; message?: string };
  switch (e?.name) {
    case 'UserAlreadyAuthenticatedException':
      return 'You are already signed in. Reload the page.';
    case 'UsernameExistsException':
      return 'An account already exists for that email. Try signing in instead.';
    case 'NotAuthorizedException':
      return 'That email and password do not match.';
    case 'UserNotFoundException':
      return 'No account for that email yet. Sign up instead.';
    case 'UserNotConfirmedException':
      return 'This account still needs the emailed code. Check your inbox.';
    case 'CodeMismatchException':
      return 'That code is not right. Check it, or ask for a new one.';
    case 'ExpiredCodeException':
      return 'That code has expired. Ask for a new one.';
    case 'InvalidPasswordException':
      return `That password is too weak. ${PASSWORD_HINT}`;
    case 'LimitExceededException':
      return 'Too many attempts. Wait a minute and try again.';
    default:
      return e?.message ?? 'Something went wrong. Try again.';
  }
}
