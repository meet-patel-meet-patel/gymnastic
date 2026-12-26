/**
 * The API with invented people, to look at the admin panel and to test it. Everything stays in
 * memory, nothing is sent, and the server only answers this computer:
 *
 *   npm run demo                                                 (here)
 *   VITE_API_URL=http://127.0.0.1:8099 npm run dev               (in frontend/, then open /admin/)
 *
 * It prints the account to sign in with. REQUIRE_ADMIN_MFA=false skips the code from the phone.
 */
import { createServer } from 'node:http';
import type { VisitStatus } from '../src/store/types.js';
import { STRONG_PASSWORD, applicationBody, apply, applyAndVerify, createStaff, harness, requestVisit, visitBody } from '../test/helpers.js';

const port = Number(process.env.PORT ?? 8099);
const origin = process.env.SITE ?? 'http://localhost:5173';
const h = harness({
  env: {
    CORS_ORIGINS: `${origin},https://ossa.test`,
    STAFF_SETUP_CODE: 'invented setup code',
    REQUIRE_ADMIN_MFA: process.env.REQUIRE_ADMIN_MFA ?? 'true',
    DEFAULT_PHONE_REGION: 'IN',
    REQUIRE_PHONE_VERIFICATION: 'false',
  },
  limits: { policies: { login_account: { points: 1000, duration: 60 }, login_ip: { points: 1000, duration: 60 } } },
});
const now = Date.now();
const set = (hoursAgo: number) => void (h.clock.now = now - hoursAgo * 3_600_000);
const day = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now + n * 86_400_000);
const person = (name: string) => ({ name, email: `${name.toLowerCase().replace(' ', '.')}@example.com` });
const newest = async () => (await h.ctx.store.visits.list({ limit: 100 })).items;

const visits: Array<[name: string, day: number, time: string, status: VisitStatus, hoursAgo: number, interests: string[], note?: string]> = [
  ['Kavya Reddy', -1, 'evening', 'requested', 90, ['strength']],
  ['Aarav Mehta', 2, 'morning', 'requested', 3, ['strength'], 'I have lifted for two years on my own. My left shoulder clicks when I press, so I would like somebody to look at it.'],
  ['Isha Desai', 2, 'evening', 'requested', 7, ['conditioning', 'recovery']],
  ['Kabir Shah', 3, 'midday', 'requested', 26, ['strength', 'conditioning', 'recovery'], 'Can I bring my wife? She wants to see the pool.'],
  ['Dev Malhotra', 9, 'evening', 'requested', 50, ['strength'], 'See https://cheap-pills.example/now for my profile'],
  ['Rohan Iyer', 0, 'midday', 'confirmed', 52, ['strength']],
  ['Tara Kulkarni', 0, 'evening', 'confirmed', 53, ['strength']],
  ['Vihaan Joshi', -1, 'morning', 'confirmed', 74, ['recovery']],
  ['Meera Nair', 4, 'morning', 'confirmed', 60, ['strength']],
  ['Arjun Verma', -3, 'midday', 'completed', 120, ['strength']],
  ['Sana Khan', -4, 'evening', 'declined', 130, ['conditioning']],
  ['Yash Gupta', -5, 'morning', 'cancelled', 140, ['strength']],
];
for (const [i, [name, d, time, status, hoursAgo, interests, note]] of visits.entries()) {
  set(hoursAgo);
  const had = new Set((await newest()).map((v) => v.id));
  await requestVisit(h, visitBody(h, { ...person(name), phone: `+91 98765 432${10 + i}`, time, interests, note }));
  const made = (await newest()).find((v) => !had.has(v.id));
  if (!made) throw new Error(`${name} was not saved`);
  await h.ctx.store.visits.patch(made.id, { day: day(d), status });
}

const applications: Array<[name: string, tier: string, hoursAgo: number, message?: string]> = [
  ['Ananya Pillai', 'patron', 40, 'I am a dancer and need strength without losing range. I can train every morning before eight.'],
  ['Rahul Bose', 'entree', 5],
  ['Farah Sheikh', 'residence', 1, 'Hello! I moved to the city last month.'],
];
for (const [i, [name, tier, hoursAgo, message]] of applications.entries()) {
  set(hoursAgo);
  await applyAndVerify(h, applicationBody({ ...person(name), phone: `+91 98200 1112${i}`, tier, message }));
}
set(9);
await apply(h, applicationBody({ ...person('Neel Trivedi'), phone: undefined }));

set(0);
const owner = await createStaff(h, { email: 'meet@club.example' });
await createStaff(h, { email: 'reviewer@club.example', role: 'reviewer' });
Object.defineProperty(h.clock, 'now', { get: () => Date.now() });
createServer(h.app).listen(port, '127.0.0.1', () => console.log(`Invented people on http://127.0.0.1:${port} for ${origin}. Sign in as ${owner.email} with ${STRONG_PASSWORD}`));
