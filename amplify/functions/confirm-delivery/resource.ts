import { defineFunction } from '@aws-amplify/backend';

/** OWNER: Parth — W7 proof of delivery. Stub scaffolded by Shikhar so the schema could freeze. */
export const confirmDelivery = defineFunction({
  name: 'confirm-delivery',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 512,
  logging: { level: 'warn', format: 'json', retention: '1 day' },
});
