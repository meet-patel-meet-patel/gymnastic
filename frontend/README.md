# MEET — Private Performance Club

A website for a private strength-and-conditioning club. React 19, TypeScript (strict, no `any`), Vite, Tailwind v4, `motion`, `lenis`, and one lazy-loaded Three.js stage.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # type-check, then production build in dist/
npm run build:hash   # same, with hash routing for static hosts that cannot rewrite URLs
npm run build:memory # in-memory routing, for sandboxed frames that do not pass the URL through
npm run preview
npm run test:browser # both forms in Chrome against the real backend, in memory (run npm ci in ../backend first)
```

## What is real and what is placeholder

Everything here is set up so nothing is invented about real people.

| Area | State | Where to change it |
| --- | --- | --- |
| Photography | None supplied. Slots show a contact-print placeholder. | `src/content/photography.ts` — map each slot key to an image path |
| Member stories and testimonials | Intentionally empty. The Register shows a ledger of reserved entries. | `src/content/stories.ts` — each entry needs `consent: true` |
| Coaches, rooms, prices | Placeholder copy. | `src/content/coaches.ts`, `house.ts`, `membership.ts` |
| Address, hours, email | Placeholder copy, shared by the home page and `/apply`. | `club` in `src/meet/content/site.ts` |
| Visit and application forms | Send to the backend at `VITE_API_URL`. | `.env` (local), `.env.production` (live) |

With no `VITE_API_URL`, the visit form is a preview and the application form opens a pre-filled `mailto:`; both say that nothing was sent. `src/lib/api/ossa-api.ts` and `debounce.ts` are copies of `backend/client/`: edit them there and copy them over (a backend test checks that they match).

## Structure

```
src/
  content/       all copy and data, typed
  components/
    brand/       Mark, wordmark, graduated dial
    layout/      nav, menu, cursor, preloader, footer
    sections/    one file per section of the home page
    ui/          buttons, masked text reveal, photo slot
    webgl/       procedural plate, kettlebell, rings and stones
  lib/           smooth scroll, page transitions, validation
  pages/         Home, Apply, NotFound
```

## Motion and accessibility

- `prefers-reduced-motion` turns off smooth scroll, the 3D idle rotation, page shutters and text reveals.
- The WebGL stage is lazy-loaded and has a static poster fallback if WebGL is unavailable.
- Keyboard focus is visible everywhere. The menu traps focus and restores it on close.
- The custom cursor only appears for fine pointers.
