import { defineFunction } from '@aws-amplify/backend';

/** OWNER: Parth — W3 shelter posts a need. Stub scaffolded by Shikhar so the schema could freeze. */
export const createRequest = defineFunction({
  name: 'create-request',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 512,
  logging: { level: 'warn', format: 'json', retention: '1 day' },
});
