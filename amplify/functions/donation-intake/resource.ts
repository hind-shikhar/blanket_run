import { defineFunction } from '@aws-amplify/backend';

/** OWNER: Kinjal — W1 donation intake. Stub scaffolded by Shikhar so the schema could freeze. */
export const createDonationIntake = defineFunction({
  name: 'donation-intake',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 512,
  logging: { level: 'warn', format: 'json', retention: '1 day' },
});
