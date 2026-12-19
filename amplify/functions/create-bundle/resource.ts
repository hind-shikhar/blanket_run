import { defineFunction } from '@aws-amplify/backend';

/** OWNER: Kinjal — W2 bundle building. Stub scaffolded by Shikhar so the schema could freeze. */
export const createBundle = defineFunction({
  name: 'create-bundle',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 512,
  logging: { level: 'warn', format: 'json', retention: '1 day' },
});
