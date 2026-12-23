/**
 * Create a staff account, or reset one's password / two-step sign-in.
 *
 *   npm run create-admin -- --email you@ossa.example --role admin
 *   npm run create-admin -- --email you@ossa.example --reset-mfa
 *
 * The password is read from the terminal (hidden), never from an argument, so it
 * does not end up in shell history or the process list.
 */
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { checkPasswordPolicy, hashPassword } from '../src/auth/password.js';
import { loadEnv } from '../src/config/env.js';
import { publicId } from '../src/lib/crypto.js';
import { createMemoryStore } from '../src/store/memory.js';
import { createMongoStore } from '../src/store/mongo.js';
import type { Role } from '../src/store/types.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function askHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    let muted = false;
    const out = new Writable({
      write(chunk, _enc, cb) {
        if (!muted) process.stdout.write(chunk);
        cb();
      },
    });
    const rl = createInterface({ input: process.stdin, output: out, terminal: true });
    process.stdout.write(prompt);
    muted = true;
    rl.question('', (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main(): Promise<void> {
  const env = loadEnv();
  if (env.DATA_STORE !== 'mongo') {
    console.error('DATA_STORE is not "mongo": an account created in memory disappears when this script exits. Set DATA_STORE=mongo and MONGO_URI.');
    process.exit(1);
  }
  const email = arg('email')?.trim().toLowerCase();
  const role = (arg('role') ?? 'admin') as Role;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Pass --email someone@example.com');
  if (role !== 'admin' && role !== 'reviewer') throw new Error('--role must be admin or reviewer');

  const store = env.MONGO_URI ? await createMongoStore(env.MONGO_URI) : createMemoryStore();
  try {
    const existing = await store.admins.findByEmail(email);

    if (process.argv.includes('--reset-mfa')) {
      if (!existing) throw new Error(`No staff account for ${email}`);
      await store.admins.patch(existing.id, { mfaEnabled: false, mfaSecretEnc: undefined, mfaPendingSecretEnc: undefined, mfaLastStep: undefined, recoveryHashes: [] });
      await store.sessions.revokeUserFamilies(existing.id, new Date(), 'mfa_reset');
      console.log(`Two-step sign-in reset for ${email}. They will be asked to set it up again at next sign-in.`);
      return;
    }

    const password = await askHidden('New password (min 12 characters): ');
    const again = await askHidden('Repeat password: ');
    if (password !== again) throw new Error('The passwords do not match.');
    const problem = checkPasswordPolicy(password, { email });
    if (problem) throw new Error(problem);
    const passwordHash = await hashPassword(password);
    const now = new Date();

    if (existing) {
      await store.admins.patch(existing.id, { passwordHash, passwordChangedAt: now, failedLogins: 0, lockedUntil: undefined, disabled: false });
      await store.sessions.revokeUserFamilies(existing.id, now, 'password_reset');
      console.log(`Password updated for ${email}. All their sessions were ended.`);
    } else {
      await store.admins.create({ id: publicId('adm'), email, passwordHash, role, disabled: false, failedLogins: 0, mfaEnabled: false, recoveryHashes: [], passwordChangedAt: now, createdAt: now });
      console.log(`Created ${role} ${email}. They will be asked to set up two-step sign-in at first login.`);
    }
  } finally {
    await store.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
