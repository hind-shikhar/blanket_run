/**
 * Create (or delete) the Playwright e2e identities on the sandbox Cognito pool.
 * Uses admin-create-user with MESSAGE_ACTION=SUPPRESS so no verification email
 * is sent and no inbox is needed, then sets a permanent password.
 *
 * Owner: Shikhar (platform). Test-only; reads e2e.local.json, which is gitignored.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('../e2e.local.json', import.meta.url), 'utf8'));
const teardown = process.argv.includes('--teardown');

const aws = (args) =>
  execFileSync('aws', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

for (const u of cfg.users) {
  try {
    if (teardown) {
      aws(['cognito-idp', 'admin-delete-user',
        '--user-pool-id', cfg.userPoolId, '--username', u.email]);
      console.log(`deleted  ${u.email}`);
      continue;
    }
    try {
      aws(['cognito-idp', 'admin-delete-user',
        '--user-pool-id', cfg.userPoolId, '--username', u.email]);
    } catch { /* not there yet: fine */ }

    aws(['cognito-idp', 'admin-create-user',
      '--user-pool-id', cfg.userPoolId,
      '--username', u.email,
      '--message-action', 'SUPPRESS',
      '--user-attributes',
      `Name=email,Value=${u.email}`,
      'Name=email_verified,Value=true',
      `Name=custom:role,Value=${u.role}`,
      `Name=custom:orgId,Value=${u.orgId}`]);

    aws(['cognito-idp', 'admin-set-user-password',
      '--user-pool-id', cfg.userPoolId,
      '--username', u.email,
      '--password', cfg.password,
      '--permanent']);

    console.log(`ready    ${u.email.padEnd(32)} role=${u.role.padEnd(9)} orgId=${u.orgId}`);
  } catch (err) {
    console.error(`FAILED   ${u.email}`);
    console.error(String(err.stderr || err.message).trim().split('\n').slice(0, 3).join('\n'));
    process.exitCode = 1;
  }
}
