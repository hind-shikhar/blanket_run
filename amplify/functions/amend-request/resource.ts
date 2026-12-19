import { defineFunction } from '@aws-amplify/backend';

/** OWNER: Parth — W8 mid-route amendment — the SECOND graded requirement. Stub scaffolded by Shikhar so the schema could freeze. */
export const amendRequest = defineFunction({
  name: 'amend-request',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 512,
  logging: { level: 'warn', format: 'json', retention: '1 day' },
});
