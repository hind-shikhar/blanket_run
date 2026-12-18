/**
 * Resolve the deployed table name and region from amplify_outputs.json, which
 * `npx ampx sandbox` writes at the repo root (and .gitignore keeps out of git).
 */
import { readFileSync, existsSync } from 'node:fs';

export interface Outputs {
  custom?: { blanketRunTableName?: string; region?: string; claimBundleFunctionName?: string };
}

export function readOutputs(): Required<NonNullable<Outputs['custom']>> {
  const path = new URL('../../amplify_outputs.json', import.meta.url);
  if (!existsSync(path)) {
    throw new Error(
      'amplify_outputs.json not found. Start the shared sandbox first:\n' +
        '  cd <repo root> && npx ampx sandbox',
    );
  }
  const outputs = JSON.parse(readFileSync(path, 'utf8')) as Outputs;
  const c = outputs.custom ?? {};
  if (!c.blanketRunTableName || !c.region) {
    throw new Error('amplify_outputs.json has no custom.blanketRunTableName — redeploy the backend.');
  }
  return {
    blanketRunTableName: c.blanketRunTableName,
    region: c.region,
    claimBundleFunctionName: c.claimBundleFunctionName ?? '',
  };
}
