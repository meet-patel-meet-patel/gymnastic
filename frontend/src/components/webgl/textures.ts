import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';

/**
 * Procedural surface detail. Everything here is drawn to a 2D canvas at
 * start-up — no image requests, no licensing, and the lettering is set in the
 * same typefaces as the rest of the site.
 */

type Ctx = CanvasRenderingContext2D;

function canvas(size: number, h = size): { c: HTMLCanvasElement; ctx: Ctx } {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return { c, ctx };
}

function tex(c: HTMLCanvasElement, srgb: boolean): CanvasTexture {
  const t = new CanvasTexture(c);
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  return t;
}

/** Text set along a circle, one glyph at a time. */
function ringText(ctx: Ctx, text: string, cx: number, cy: number, radius: number, font: string, fill: string) {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = fill;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const step = (Math.PI * 2) / text.length;
  for (let i = 0; i < text.length; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(i * step);
    ctx.translate(0, -radius);
    ctx.fillText(text[i] ?? '', 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

export interface PlateFace {
  map: CanvasTexture;
  bump: CanvasTexture;
}

/** Cast-iron plate face with brass-filled lettering and engraved rings. */
export function plateFace(weight: string, size = 1024): PlateFace {
  const mid = size / 2;
  const mono = `500 ${size * 0.04}px "DM Mono", ui-monospace, monospace`;
  const serif = `italic 500 ${size * 0.34}px "Bodoni Moda Variable", "Bodoni 72", serif`;

  // Whole repeats only, so the legend closes on itself with no clipped join.
  const unit = `OSSA · CALIBRATED ${weight} KG · TOLERANCE ±0.01 · `;
  const band = unit.repeat(Math.max(1, Math.round(76 / unit.length)));

  // --- colour -----------------------------------------------------------
  const a = canvas(size);
  const g = a.ctx.createRadialGradient(mid * 0.85, mid * 0.8, size * 0.05, mid, mid, mid);
  g.addColorStop(0, '#4a4740');
  g.addColorStop(0.6, '#2a2924');
  g.addColorStop(1, '#171713');
  a.ctx.fillStyle = g;
  a.ctx.fillRect(0, 0, size, size);
  // cast grain
  for (let i = 0; i < 9000; i++) {
    a.ctx.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.045})`;
    const s = 1 + Math.random() * 2.2;
    a.ctx.fillRect(Math.random() * size, Math.random() * size, s, s);
  }
  const rings: Array<[number, number]> = [
    [0.975, 4],
    [0.915, 2],
    [0.745, 2],
    [0.685, 4],
    [0.46, 2],
  ];
  rings.forEach(([r, w]) => {
    a.ctx.beginPath();
    a.ctx.arc(mid, mid, mid * r, 0, Math.PI * 2);
    a.ctx.lineWidth = w;
    a.ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    a.ctx.stroke();
    a.ctx.beginPath();
    a.ctx.arc(mid, mid, mid * r + w, 0, Math.PI * 2);
    a.ctx.lineWidth = 1;
    a.ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    a.ctx.stroke();
  });
  ringText(a.ctx, band, mid, mid, mid * 0.835, mono, '#c9a96e');
  // graduated ticks
  for (let i = 0; i < 120; i++) {
    const ang = (i / 120) * Math.PI * 2;
    const long = i % 5 === 0;
    a.ctx.beginPath();
    a.ctx.moveTo(mid + Math.cos(ang) * mid * 0.7, mid + Math.sin(ang) * mid * 0.7);
    a.ctx.lineTo(mid + Math.cos(ang) * mid * (long ? 0.745 : 0.725), mid + Math.sin(ang) * mid * (long ? 0.745 : 0.725));
    a.ctx.strokeStyle = 'rgba(201,169,110,0.7)';
    a.ctx.lineWidth = long ? 2.5 : 1.2;
    a.ctx.stroke();
  }
  a.ctx.fillStyle = '#c9a96e';
  a.ctx.font = serif;
  a.ctx.textAlign = 'center';
  a.ctx.textBaseline = 'middle';
  a.ctx.fillText(weight.split('.')[0] ?? weight, mid, mid - size * 0.02);
  a.ctx.font = `500 ${size * 0.05}px "DM Mono", monospace`;
  a.ctx.fillText('KG', mid, mid + size * 0.2);

  // --- relief -----------------------------------------------------------
  const b = canvas(size);
  b.ctx.fillStyle = '#808080';
  b.ctx.fillRect(0, 0, size, size);
  rings.forEach(([r, w]) => {
    b.ctx.beginPath();
    b.ctx.arc(mid, mid, mid * r, 0, Math.PI * 2);
    b.ctx.lineWidth = w * 1.6;
    b.ctx.strokeStyle = '#2c2c2c';
    b.ctx.stroke();
  });
  ringText(b.ctx, band, mid, mid, mid * 0.835, mono, '#ffffff');
  b.ctx.fillStyle = '#ffffff';
  b.ctx.font = serif;
  b.ctx.textAlign = 'center';
  b.ctx.textBaseline = 'middle';
  b.ctx.fillText(weight.split('.')[0] ?? weight, mid, mid - size * 0.02);
  b.ctx.font = `500 ${size * 0.05}px "DM Mono", monospace`;
  b.ctx.fillText('KG', mid, mid + size * 0.2);

  return { map: tex(a.c, true), bump: tex(b.c, false) };
}

/** Brass medallion for the kettlebell. */
export function medallion(weight: string, size = 512): CanvasTexture {
  const { c, ctx } = canvas(size);
  const mid = size / 2;
  const g = ctx.createRadialGradient(mid * 0.8, mid * 0.75, 20, mid, mid, mid);
  g.addColorStop(0, '#e1c88f');
  g.addColorStop(1, '#a8884f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(26,23,16,0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(mid, mid, mid * 0.9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#1a1710';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `italic 500 ${size * 0.5}px "Bodoni Moda Variable", serif`;
  ctx.fillText(weight, mid, mid - size * 0.04);
  ctx.font = `500 ${size * 0.07}px "DM Mono", monospace`;
  ctx.fillText('KG · OSSA', mid, mid + size * 0.3);
  return tex(c, true);
}

/** Diamond cross-hatch — the barbell's knurl — as a bump map. */
export function knurl(): CanvasTexture {
  const { c, ctx } = canvas(128);
  ctx.fillStyle = '#6a6a6a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  for (let i = -128; i < 256; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  const t = tex(c, false);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(2, 40);
  return t;
}

/** Ash-wood grain, running with the ring. */
export function woodGrain(): { map: CanvasTexture; bump: CanvasTexture } {
  const { c, ctx } = canvas(512);
  ctx.fillStyle = '#b98f58';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 520; i++) {
    const y = Math.random() * 512;
    const w = 0.6 + Math.random() * 3;
    const dark = Math.random() > 0.35;
    ctx.fillStyle = dark ? `rgba(110,72,36,${0.05 + Math.random() * 0.16})` : `rgba(240,220,180,${0.05 + Math.random() * 0.12})`;
    ctx.fillRect(0, y, 512, w);
  }
  const map = tex(c, true);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(4, 1);
  const { c: c2, ctx: ctx2 } = canvas(512);
  ctx2.fillStyle = '#777';
  ctx2.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 380; i++) {
    ctx2.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},0.10)`;
    ctx2.fillRect(0, Math.random() * 512, 512, 0.6 + Math.random() * 2);
  }
  const bump = tex(c2, false);
  bump.wrapS = bump.wrapT = RepeatWrapping;
  bump.repeat.set(4, 1);
  return { map, bump };
}

/** Soft mottled relief for stone. */
export function stoneNoise(): CanvasTexture {
  const { c, ctx } = canvas(256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 2 + Math.random() * 14;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const v = Math.random() > 0.5 ? 255 : 0;
    g.addColorStop(0, `rgba(${v},${v},${v},0.16)`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = tex(c, false);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Contact shadow: a radial fall-off, black to transparent. */
export function contactShadow(): CanvasTexture {
  const { c, ctx } = canvas(256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(0,0,0,0.72)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.38)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return tex(c, true);
}
