import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { rooms } from '@/content/house';
import { EXPO, cn } from '@/lib/cn';
import { FadeUp, RevealText } from '@/components/ui/Reveal';
import { SectionLabel } from '@/components/ui/Bits';

/* --------------------------------------------------------------------------
 * Plan geometry. One drawing, 1200 × 712 units. Rooms are polygons; each room
 * also owns the furniture drawn inside it.
 * ------------------------------------------------------------------------ */
interface Zone {
  id: number;
  points: string;
  badge: [number, number];
  /** Horizontal centre in plan units, used to pan the plan on small screens. */
  cx: number;
  draw: () => ReactNode;
}

const platformX = [360, 478, 596, 714];
const platformY = [96, 206];

const ZONES: Zone[] = [
  {
    id: 1,
    points: '40,40 320,40 320,250 40,250',
    badge: [72, 74],
    cx: 180,
    draw: () => (
      <>
        <rect x="64" y="104" width="148" height="22" />
        <path d="M64 104l148 22M64 126l148-22" opacity="0.35" />
        <circle cx="96" cy="190" r="15" />
        <circle cx="160" cy="206" r="15" />
        <rect x="64" y="52" width="170" height="8" />
        {Array.from({ length: 8 }, (_, i) => (
          <line key={i} x1={80 + i * 21} y1="52" x2={80 + i * 21} y2="60" />
        ))}
        <rect x="278" y="92" width="30" height="140" />
        {Array.from({ length: 6 }, (_, i) => (
          <line key={i} x1="278" y1={115 + i * 23} x2="308" y2={115 + i * 23} />
        ))}
      </>
    ),
  },
  {
    id: 2,
    points: '320,40 860,40 860,430 320,430',
    badge: [352, 74],
    cx: 590,
    draw: () => (
      <>
        {platformY.flatMap((y) =>
          platformX.map((x) => (
            <g key={`${x}-${y}`}>
              <rect x={x} y={y} width="88" height="88" />
              <circle cx={x + 44} cy={y + 44} r="27" />
              <circle cx={x + 44} cy={y + 44} r="9" />
              <line x1={x + 6} y1={y + 44} x2={x + 82} y2={y + 44} />
            </g>
          )),
        )}
        <rect x="352" y="332" width="476" height="18" />
        {Array.from({ length: 14 }, (_, i) => (
          <circle key={i} cx={370 + i * 33.5} cy="341" r="5.5" />
        ))}
        <path d="M352 390h476" strokeDasharray="2 6" />
        {Array.from({ length: 9 }, (_, i) => (
          <rect key={i} x={356 + i * 53} y="372" width="10" height="10" />
        ))}
      </>
    ),
  },
  {
    id: 3,
    points: '40,250 320,250 320,430 40,430',
    badge: [72, 282],
    cx: 180,
    draw: () => (
      <>
        <line x1="133" y1="250" x2="133" y2="430" />
        <line x1="226" y1="250" x2="226" y2="430" />
        {[86, 179, 272].map((x) => (
          <g key={x}>
            <circle cx={x} cy="370" r="20" />
            <circle cx={x} cy="370" r="6" />
            <rect x={x - 22} y="318" width="44" height="12" />
            <path d={`M${x - 36} 430a22 22 0 0 1 22-22`} />
          </g>
        ))}
      </>
    ),
  },
  {
    id: 4,
    points: '40,430 860,430 860,560 40,560',
    badge: [72, 462],
    cx: 450,
    draw: () => (
      <>
        {[478, 502, 526].map((y) => (
          <line key={y} x1="72" y1={y} x2="828" y2={y} strokeDasharray={y === 502 ? '1 6' : undefined} />
        ))}
        {[0, 5, 10, 15, 20, 25, 30].map((m) => {
          const x = 72 + m * 25.2;
          return (
            <g key={m}>
              <line x1={x} y1="470" x2={x} y2="534" />
              <text x={x} y="550" textAnchor="middle" fontSize="10" className="label-svg" fill="currentColor" stroke="none">
                {m}
              </text>
            </g>
          );
        })}
        <rect x="84" y="486" width="46" height="12" />
        <rect x="84" y="510" width="46" height="12" />
      </>
    ),
  },
  {
    id: 5,
    points: '40,560 860,560 860,660 40,660',
    badge: [72, 592],
    cx: 450,
    draw: () => (
      <>
        <rect x="72" y="610" width="360" height="22" />
        <path d="M72 610l360 22M72 632l360-22" opacity="0.3" />
        {Array.from({ length: 6 }, (_, i) => (
          <circle key={i} cx={510 + i * 62} cy="620" r="17" />
        ))}
      </>
    ),
  },
  {
    id: 6,
    points: '860,40 1040,40 1160,160 1160,410 860,410',
    badge: [892, 74],
    cx: 1010,
    draw: () => (
      <>
        <circle cx="1010" cy="240" r="108" />
        <circle cx="1010" cy="240" r="76" />
        <circle cx="1010" cy="240" r="44" strokeDasharray="2 5" />
        <circle cx="1010" cy="240" r="6" />
        {Array.from({ length: 36 }, (_, i) => {
          const a = (i / 36) * Math.PI * 2;
          return <line key={i} x1={1010 + Math.cos(a) * 108} y1={240 + Math.sin(a) * 108} x2={1010 + Math.cos(a) * 118} y2={240 + Math.sin(a) * 118} />;
        })}
        <circle cx="976" cy="240" r="13" />
        <circle cx="1044" cy="240" r="13" />
      </>
    ),
  },
  {
    id: 7,
    points: '860,410 1160,410 1160,660 860,660',
    badge: [892, 442],
    cx: 1010,
    draw: () => (
      <>
        <rect x="886" y="466" width="124" height="92" />
        {[486, 506, 526].map((y) => (
          <line key={y} x1="898" y1={y} x2="998" y2={y} />
        ))}
        <rect x="1030" y="466" width="106" height="92" />
        {Array.from({ length: 5 }, (_, r) =>
          Array.from({ length: 4 }, (_, c) => <circle key={`${r}${c}`} cx={1048 + c * 26} cy={484 + r * 17} r="1.6" fill="currentColor" />),
        )}
        <circle cx="956" cy="618" r="40" />
        <circle cx="956" cy="618" r="28" strokeDasharray="2 4" />
        <circle cx="956" cy="618" r="5" />
        {Array.from({ length: 4 }, (_, i) => (
          <rect key={i} x={1042 + i * 24} y="590" width="18" height="40" />
        ))}
      </>
    ),
  },
];

/* ----------------------------------------------------------------- component */
function Plan({ active, onSelect }: { active: number; onSelect: (id: number) => void }) {
  return (
    <svg viewBox="0 0 1200 712" className="h-auto w-full text-ink" role="group" aria-label="Floor plan of the house, seven rooms. Select a room to read about it.">
      <text x="40" y="22" className="label-svg" fontSize="11" fill="currentColor" style={{ letterSpacing: '0.14em' }}>
        PLAN — LEVEL 00 — SCALE 1:200
      </text>
      <g transform="translate(1146 14)" aria-hidden="true">
        <path d="M0 -4v22M-5 4l5-8 5 8" stroke="currentColor" strokeWidth="1" fill="none" />
        <text x="0" y="32" textAnchor="middle" fontSize="10" className="label-svg" fill="currentColor">
          N
        </text>
      </g>

      {ZONES.map((z) => {
        const isActive = z.id === active;
        const room = rooms.find((r) => r.id === z.id)!;
        return (
          <g
            key={z.id}
            role="button"
            tabIndex={0}
            aria-pressed={isActive}
            aria-label={`Room ${z.id}: ${room.name}, ${room.tag}`}
            onClick={() => onSelect(z.id)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && onSelect(z.id)}
            onFocus={() => onSelect(z.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(z.id);
              }
            }}
            className="cursor-pointer outline-none [&:focus-visible>polygon]:stroke-brass [&:focus-visible>polygon]:stroke-[3]"
            style={{ color: isActive ? '#e6e0d1' : '#0d0e0c', transition: 'color .5s' }}
          >
            <polygon
              points={z.points}
              fill="#0d0e0c"
              fillOpacity={isActive ? 1 : 0}
              stroke="#0d0e0c"
              strokeWidth="1.5"
              style={{ transition: 'fill-opacity .6s cubic-bezier(.16,1,.3,1)' }}
            />
            <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
              {z.draw()}
            </g>
            <circle cx={z.badge[0]} cy={z.badge[1]} r="15" fill={isActive ? '#bfa06a' : 'none'} stroke={isActive ? '#bfa06a' : 'currentColor'} strokeWidth="1.2" style={{ transition: 'fill .5s' }} />
            <text x={z.badge[0]} y={z.badge[1] + 4.5} textAnchor="middle" fontSize="13" className="label-svg" fill={isActive ? '#0d0e0c' : 'currentColor'}>
              {z.id}
            </text>
            <text x={z.badge[0] + 26} y={z.badge[1] + 4.5} fontSize="12" className="label-svg" fill="currentColor" style={{ letterSpacing: '0.16em' }}>
              {room.name.toUpperCase()}
            </text>
          </g>
        );
      })}

      {/* walls drawn last so room fills never swallow them */}
      <polygon
        points="40,40 1040,40 1160,160 1160,660 40,660"
        fill="none"
        stroke="#0d0e0c"
        strokeWidth="4"
        strokeLinejoin="miter"
        pointerEvents="none"
      />
      <g stroke="#0d0e0c" strokeWidth="2" pointerEvents="none" fill="none">
        <path d="M320 40v390M40 250h280M40 430h820M40 560h820M860 40v620M860 410h300" />
      </g>

      <g transform="translate(40 690)" fill="currentColor" aria-hidden="true">
        <path d="M0 0h60M0 -4v8M30 -4v8M60 -4v8" stroke="currentColor" strokeWidth="1" fill="none" />
        <text x="72" y="4" fontSize="10" className="label-svg">
          0 — 5 — 10 M
        </text>
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ section */
export function House() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(2);
  const scroller = useRef<HTMLDivElement>(null);
  const room = rooms.find((r) => r.id === active) ?? rooms[0]!;

  // On small screens the plan pans so the chosen room stays in view.
  useEffect(() => {
    const el = scroller.current;
    if (!el || el.scrollWidth <= el.clientWidth + 4) return;
    const zone = ZONES.find((z) => z.id === active);
    if (!zone) return;
    const x = (zone.cx / 1200) * el.scrollWidth - el.clientWidth / 2;
    el.scrollTo({ left: x, behavior: reduce ? 'auto' : 'smooth' });
  }, [active, reduce]);

  return (
    <section id="house" data-theme="light" data-section="house" className="relative bg-paper text-ink">
      <div className="shell pb-[clamp(5rem,10vw,10rem)] pt-[clamp(6rem,12vw,12rem)]">
        <div className="grid-12 items-end gap-y-8">
          <div className="col-span-12 lg:col-span-7">
            <SectionLabel numeral="III">The House</SectionLabel>
            <RevealText
              as="h2"
              text="Seven rooms, *drawn* to scale."
              className="display mt-6 text-[clamp(3rem,8vw,9.2rem)] leading-[0.92]"
            />
          </div>
          <FadeUp className="col-span-12 max-w-[38ch] text-[1.0625rem] leading-relaxed text-stone lg:col-span-4 lg:col-start-9">
            <p>
              Every room has one purpose and is built for it: north light over the lifting floor, a lane that is genuinely thirty metres long, a studio that is quiet because it was designed to be.
            </p>
          </FadeUp>
        </div>

        {/* the plan */}
        <div className="-mx-[var(--shell)] mt-14 lg:mx-0 lg:mt-20">
          <div ref={scroller} className="overflow-x-auto overscroll-x-contain px-[var(--shell)] [scrollbar-width:none] lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden" data-cursor="Explore">
            <div className="min-w-[860px] lg:min-w-0">
              <Plan active={active} onSelect={setActive} />
            </div>
          </div>
          <p className="label mt-3 flex items-center gap-3 px-[var(--shell)] text-stone lg:hidden" aria-hidden="true">
            <span className="h-px w-8 bg-current opacity-50" />
            Swipe the plan, or choose a room below
          </p>
        </div>

        {/* room index */}
        <div role="group" aria-label="Rooms" className="mt-8 flex gap-x-1 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex-wrap">
          {rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={r.id === active}
              onClick={() => setActive(r.id)}
              className={cn(
                'label shrink-0 border px-4 py-2.5 transition-colors duration-500',
                r.id === active ? 'border-ink bg-ink text-bone' : 'border-ink/25 text-stone hover:border-ink hover:text-ink',
              )}
            >
              {String(r.id).padStart(2, '0')} · {r.name}
            </button>
          ))}
        </div>

        {/* readout */}
        <div className="mt-10 border-t border-ink pt-8" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={room.id}
              className="grid-12 gap-y-8"
              initial={reduce ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -10 }}
              transition={{ duration: 0.5, ease: EXPO }}
            >
              <div className="col-span-12 lg:col-span-5">
                <p className="label text-bronze">
                  Room {String(room.id).padStart(2, '0')} · {room.tag}
                </p>
                <h3 className="display mt-3 text-[clamp(2.8rem,6vw,6.4rem)] leading-[0.95]">{room.name}</h3>
              </div>
              <p className="col-span-12 max-w-[44ch] text-[1.0625rem] leading-relaxed text-stone lg:col-span-4">{room.description}</p>
              <dl className="col-span-12 lg:col-span-3">
                {room.specs.map((s) => (
                  <div key={s.label} className="flex items-baseline justify-between gap-6 border-b border-ink/20 py-2.5 first:pt-0">
                    <dt className="label text-stone">{s.label}</dt>
                    <dd className="text-right text-[0.92rem]">{s.value}</dd>
                  </div>
                ))}
              </dl>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
