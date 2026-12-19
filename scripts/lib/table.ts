/**
 * Resolve the deployed backend's custom outputs from amplify_outputs.json,
 * which `npx ampx sandbox` writes at the repo root.
 *
 * Returns the whole `custom` block rather than a hand-picked subset. The
 * earlier version whitelisted three fields, so every function name added to
 * backend.ts afterwards was silently dropped and the caller saw "missing from
 * amplify_outputs.json" about a value that was sitting right there.
 */
import { readFileSync, existsSync } from 'node:fs';

export type Outputs = Record<string, string | undefined>;

/** What readOutputs guarantees: the two keys it refuses to return without. */
export type ResolvedOutputs = Outputs & { blanketRunTableName: string; region: string };

export function readOutputs(): ResolvedOutputs {
  const path = new URL('../../amplify_outputs.json', import.meta.url);
  if (!existsSync(path)) {
    throw new Error(
      'amplify_outputs.json not found. Start the shared sandbox first:\n' +
        '  cd <repo root> && npx ampx sandbox',
    );
  }
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as { custom?: Outputs };
  const custom = parsed.custom ?? {};
  if (!custom['blanketRunTableName'] || !custom['region']) {
    throw new Error(
      'amplify_outputs.json has no custom.blanketRunTableName — redeploy the backend.',
    );
  }
  return custom as ResolvedOutputs;
}
