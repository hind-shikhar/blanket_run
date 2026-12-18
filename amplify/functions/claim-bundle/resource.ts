import { defineFunction } from '@aws-amplify/backend';

/**
 * OWNER: Shikhar. The contention core.
 *
 * §16 rule 4: log retention 1 day, LOG_LEVEL=warn outside prod, and never log
 * full event payloads. CloudWatch's 5 GB/month ingest allowance is the quietest
 * way a hackathon team ends up off the free tier.
 */
export const claimBundle = defineFunction({
  name: 'claim-bundle',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 512,
  logging: { level: 'warn', format: 'json', retention: '1 day' },
});
