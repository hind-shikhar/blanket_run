import { defineFunction } from '@aws-amplify/backend';

/** OWNER: Kinjal — W2b, carve a smaller bundle out of an available one. */
export const splitBundle = defineFunction({
  name: 'split-bundle',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 512,
  logging: { level: 'warn', format: 'json', retention: '1 day' },
});
