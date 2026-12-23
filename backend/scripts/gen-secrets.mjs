#!/usr/bin/env node
// Prints four independent 32-byte secrets. Paste them into your secret manager or .env.
// Never reuse one value for two names: they protect different things.
import { randomBytes } from 'node:crypto';

for (const name of ['JWT_SECRET', 'HMAC_KEY', 'DATA_ENCRYPTION_KEY', 'BLIND_INDEX_KEY']) {
  console.log(`${name}=${randomBytes(32).toString('base64')}`);
}
console.error('\nKeep these private. Losing DATA_ENCRYPTION_KEY or BLIND_INDEX_KEY makes stored applicant data unreadable or unsearchable.');
