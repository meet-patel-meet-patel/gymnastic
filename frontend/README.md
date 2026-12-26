# MEET website

React 19, Vite, TypeScript and plain CSS. No UI library.

    npm install
    npm run dev            # http://localhost:5173, talks to the backend in VITE_API_URL (.env)
    npm run build          # type check and production build into dist/
    CHROME_PATH=/path/to/chrome npm run test:browser   # both forms, every page and the admin panel, against the real backend

## Where to change things

| What | Where |
| --- | --- |
| Address, opening hours, email, phone, map link, house rules | `src/content/club.ts` |
| Training, example sessions and weeks | `src/content/training.ts` |
| Memberships, comparison, questions | `src/content/membership.ts` |
| Coaching, the twelve-week example, joining steps | `src/content/coaching.ts` |
| Pages, their addresses, titles and descriptions | `src/routes.tsx` |
| Colours, type, spacing | `src/styles/tokens.css`, `src/styles/base.css` |
| The rooms on the club page | `src/content/rooms.ts` |
| Days and times a visit can be booked | `src/lib/dates.ts` (the server has the same rule) |

Everything marked `SAMPLE` is a placeholder. Replace it with the club's real details before launch.

## How it is built

The whole site is one place. A single WebGL canvas (the stage) stays behind every page and draws the club: a photograph of
each room, rebuilt as a room you can walk into, letters of lit onyx standing in it, and people in front of them who turn
into glowing dust when you scroll past.

- `src/stage/engine.ts` and `shaders.ts`: the stage itself. It loads pictures, writes the letters, measures how fast the
  device is, and lowers its own sharpness before anything stutters.
- `src/stage/rooms.ts` and `figures.ts`: where the lines of each room meet, and how tall each person is. A new room needs
  a picture in `public/stage` (`<name>-wide` 16:9 and `<name>-tall`, AVIF and WebP) and one line here.
- `src/stage/scenes.ts`: how a page opens (`opening`) and ends (`goodnight`). `src/pages/home/scene.ts` is the walk
  through the club on the home page.
- `useZone(ref, draw)` in `src/stage/Stage.tsx`: gives a section of a page the stage while it is on the screen.
- Without WebGL, on devices without a graphics chip, and when the visitor asks for less motion, every page shows still
  photographs instead (`src/stage/Still.tsx`). The first screen of the home page has one for every shape of screen
  (`public/stage/still-slim`, `-tall`, `-square`, `-broad`, `-wide`), so that its letters are never cut at the sides. They
  are photographs of the stage itself: when the opening changes, take them again with `scripts/stills.mjs`.
- `src/lib/door.tsx`: the bronze doors between pages, scroll position and focus. Use `Go` for links inside the site.
- `src/lib/depth.tsx`: parallax. `Depth` moves an element slower or faster than the page, `Pinned` holds a scene and gives
  it a progress from 0 to 1.
- `src/pages/<page>`: one folder per page, loaded only when it is opened.
- `src/lib/api`: the client for the backend. It is a copy of `backend/client`; edit it there and copy it over (a test
  compares them).
- `src/admin`: the admin panel at `/admin`, for the visit requests and applications. It is a program of its own with its own
  plain look, built right after the site (`vite.config.ts`), so nothing in it changes what visitors load. `entries.ts`
  holds its words, lists and steps, `cabinet.ts` what it has fetched. In development it is at `/admin/`, and
  `npm run demo` in `backend/` gives it invented people. Security headers and the way for the session cookie are in
  `vercel.json`: if the API moves, change its address there too.
- `vite.config.ts` writes one HTML file per page with its own title and description, plus the sitemap.

## Pictures

The rooms, the objects and the people on the stage were made with image generators for this site. Photographs with a
`source` in `src/content/photos.ts` are free-licence pictures from Unsplash. Nobody shown is a member or a coach of the
club: replace the people with your own when you have photographs.
