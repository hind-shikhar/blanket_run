import { defineFunction } from '@aws-amplify/backend';

/** OWNER: Aaryaa — W7, the volunteer reports they have set off. */
export const startRun = defineFunction({
  name: 'start-run',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 512,
  logging: { level: 'warn', format: 'json', retention: '1 day' },
});
