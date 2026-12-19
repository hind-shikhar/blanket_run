import { defineAuth } from '@aws-amplify/backend';

/**
 * amplify/auth/resource.ts — OWNER: Shikhar (§9).
 *
 * §0 SCOPE LOCK: email sign-in plus a `role` attribute, read by ONE entry
 * screen. The four Cognito GROUPS with per-model authorization rules are [v2] —
 * v1 authorizes by role attribute, which is enough for one trusted team and
 * saves the group-plumbing hours.
 *
 * §16: threat protection stays OFF. It is a paid add-on.
 * §11: no SMS / OTP. Email only — India's DLT registration for SMS senders is
 * not something to discover at 2am.
 */
export const auth = defineAuth({
  loginWith: {
    email: {
      verificationEmailSubject: 'Your Blanket Run verification code',
      verificationEmailBody: (code: () => string) =>
        `Welcome to Blanket Run. Your verification code is ${code()}.`,
    },
  },
  userAttributes: {
    /**
     * 'hub' | 'shelter' | 'volunteer' — see packages/domain Role.
     * Mutable so an admin can repair a mis-selected role without a new account.
     */
    'custom:role': {
      dataType: 'String',
      mutable: true,
      minLen: 3,
      maxLen: 16,
    },
    /**
     * The hubId / shelterId / volunteerId this login acts as. Set at sign-up,
     * read by the entry screen to route straight into the right console.
     */
    'custom:orgId': {
      dataType: 'String',
      mutable: true,
      minLen: 1,
      maxLen: 64,
    },
    preferredUsername: {
      mutable: true,
      required: false,
    },
  },
});
