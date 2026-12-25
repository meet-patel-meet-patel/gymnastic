import { AIR_FRAG, AIR_VERT, BODY_FRAG, BODY_VERT, FRAG, VERT } from './shaders';
import { FIGURES, type FigureId } from './figures';
import { box, depthOf, doorsOf, PICTURE, ROOMS, TALL, type RoomId } from './rooms';
import { bitmap } from '../lib/asset';

export type Word = {
  text: string;
  /** Width and height of the letters in metres, and the height of their lower edge against the eye. */
  width: number;
  height: number;
  base: number;
  z: number;
  /** 0 dark, 1 lit: the letters switch on one after the other. */
  light: number;
  show?: number;
  thick?: number;
  /** Free space in the middle, as a share of the width: room for somebody to stand. */
  gap?: number;
};
export type Figure = {
  who: FigureId;
  z: number;
  x?: number;
  /** 0 whole, 1.45 blown away. */
  dust?: number;
  light?: number;
  wind?: number;
};
export type View = {
  room: RoomId;
  next?: RoomId;
  /** Metres walked into the room, to the side and up. */
  z: number;
  x?: number;
  y?: number;
  yaw?: number;
  pitch?: number;
  /** How far the doors at the end of the room are open, in radians. The bronze doors on the street stand ajar at 0.56. */
  open?: number;
  /** You are about to walk through: everything around the doors goes dark (0 to 1). */
  pass?: number;
  word?: Word;
  nextWord?: Word;
  figure?: Figure;
  /** Somebody waiting in the next room, seen through its door. */
  nextFigure?: Figure;
  exposure?: number;
  flash?: readonly [number, number, number, number];
  vignette?: number;
  air?: number;
  /** Zoom: 1 shows the photograph as it was taken. */
  zoom?: number;
  /** Move the whole picture up, or to the left, by this many pixels: to let it leave together with the page, or to stand beside it. */
  rise?: number;
  left?: number;
};
export type Frame = {
  time: number;
  /** Seconds since the last frame. */
  dt: number;
  w: number;
  h: number;
  tall: boolean;
  /** Pointer or tilt, -1 to 1, softened. */
  px: number;
  py: number;
  /** How many metres are visible from the middle to the side, at a distance of z metres. */
  reach: (z: number) => number;
  /** Height of the top edge of the screen above the eye, at a distance of z metres. */
  top: (z: number, room: RoomId) => number;
  /** Where the floor is, in pixels from the top of the screen, at a distance of z metres. */
  floor: (z: number, room: RoomId) => number;
  /** Has this picture arrived? */
  ready: (name: RoomId | FigureId | 'onyx') => boolean;
};
export type Scene = (f: Frame) => View | null;

type Uniforms = Record<string, [WebGLUniformLocation, number]>;
type Program = { program: WebGLProgram; u: Uniforms };
const POINTS = { tall: 11000, wide: 26000 } as const;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const upright = () => innerWidth / innerHeight < 0.8;

/** Draws the club. One instance for the whole site; pages hand it a scene. */
export class Stage {
  /** An upright screen gets its own, narrower pictures. */
  tall: boolean;
  private gl: WebGL2RenderingContext;
  private main: Program;
  private airP: Program;
  private bodyP: Program;
  private vao: { full: WebGLVertexArrayObject; air: WebGLVertexArrayObject };
  private dust = new Map<string, { vao: WebGLVertexArrayObject; count: number }>();
  private textures = new Map<string, WebGLTexture>();
  private loading = new Map<string, Promise<void>>();
  private words = new Map<string, WebGLTexture>();
  private empty: WebGLTexture;
  private scene: Scene | null = null;
  private raf = 0;
  private last = 0;
  private start = performance.now();
  private pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  private busyUntil = 0;
  private scale: number;
  private slow = 0;
  private count = 0;
  private skip = false;
  private w = 1;
  private h = 1;
  private alive = true;
  private shown = false;
  onDraw: ((visible: boolean) => void) | null = null;
  onLost: (() => void) | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('no WebGL 2');
    this.gl = gl;
    this.tall = upright();
    this.main = this.link(VERT, FRAG);
    this.airP = this.link(AIR_VERT, AIR_FRAG);
    this.bodyP = this.link(BODY_VERT, BODY_FRAG);
    const full = gl.createVertexArray();
    gl.bindVertexArray(full);
    this.attribute(this.main.program, 'p', new Float32Array([-1, -1, 3, -1, -1, 3]), 2);
    const air = gl.createVertexArray();
    gl.bindVertexArray(air);
    this.attribute(this.airP.program, 's', Float32Array.from({ length: 4 * 420 }, () => Math.random()), 4);
    this.vao = { full, air };
    this.empty = this.texture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    this.scale = this.most();
    this.resize();
    addEventListener('resize', this.resize);
    addEventListener('scroll', this.touch, { passive: true });
    addEventListener('pointermove', this.point, { passive: true });
    addEventListener('deviceorientation', this.tilt);
    document.addEventListener('visibilitychange', this.see);
    canvas.addEventListener('webglcontextlost', this.lost);
  }

  /** Show a scene. `null` rests the stage. */
  play(scene: Scene | null) {
    this.scene = scene;
    this.touch();
    if (scene && !this.raf && !document.hidden) this.raf = requestAnimationFrame(this.frame);
  }
  destroy() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.resize);
    removeEventListener('scroll', this.touch);
    removeEventListener('pointermove', this.point);
    removeEventListener('deviceorientation', this.tilt);
    document.removeEventListener('visibilitychange', this.see);
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    if (!this.canvas.isConnected) this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** Fetch what a room needs. Safe to call often. */
  load(name: RoomId | FigureId | 'onyx' | 'leaves'): Promise<void> {
    const known = this.loading.get(name);
    if (known) return known;
    const size = this.tall ? 'tall' : 'wide';
    const jobs: Array<Promise<unknown>> = [];
    if (name === 'leaves') jobs.push(this.fetch('leaf-left', '/stage/leaf-left'), this.fetch('leaf-right', '/stage/leaf-right'));
    else if (name === 'onyx') jobs.push(this.fetch('onyx', '/stage/onyx', true));
    else if (name in FIGURES) jobs.push(this.fetch(name, `/stage/${name}-${size}`, false, true));
    else jobs.push(this.fetch(name, `/stage/${name}-${size}`));
    const job = Promise.all(jobs).then(
      () => this.touch(),
      () => void this.loading.delete(name),
    );
    this.loading.set(name, job);
    return job;
  }

  private async fetch(key: string, path: string, repeat = false, points = false) {
    const image = await bitmap(path);
    if (!this.alive) return;
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE15);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    this.finish(repeat);
    if (points) this.scatter(key, image);
    this.textures.set(key, t);
    image.close();
  }

  /** Take points from somebody's photograph, for the dust they turn into. */
  private scatter(key: string, image: ImageBitmap) {
    const gl = this.gl;
    const c = document.createElement('canvas');
    c.height = 300;
    c.width = Math.round((300 * image.width) / image.height);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(image, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const want = this.tall ? POINTS.tall : POINTS.wide;
    const u = new Float32Array(want * 2);
    const col = new Float32Array(want * 4);
    const s = new Float32Array(want * 4);
    let n = 0;
    for (let i = 0; i < want * 12 && n < want; i++) {
      const x = Math.random();
      const y = Math.random();
      const k = (Math.floor(y * c.height) * c.width + Math.floor(x * c.width)) * 4;
      if (d[k + 3] < 120) continue;
      u.set([x, y], n * 2);
      col.set([d[k] / 255, d[k + 1] / 255, d[k + 2] / 255, 1], n * 4);
      s.set([Math.random(), Math.random(), Math.random(), Math.random()], n * 4);
      n++;
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    this.attribute(this.bodyP.program, 'u', u, 2);
    this.attribute(this.bodyP.program, 'col', col, 4);
    this.attribute(this.bodyP.program, 's', s, 4);
    this.dust.set(key, { vao, count: n });
  }

  /** Letters as a texture: red says where a letter is, green which one. A border leaves room for their glow. */
  private word(w: Word): { t: WebGLTexture; pad: number } {
    const pad = 0.24;
    const aspect = w.width / w.height;
    const key = `${w.text}|${aspect.toFixed(2)}|${w.gap ?? 0}`;
    const known = this.words.get(key);
    if (known) return { t: known, pad };
    const limit = this.tall ? 1536 : 2560;
    const tall = Math.min(1024, Math.round(limit / (aspect + pad * 2)));
    const c = document.createElement('canvas');
    c.width = Math.round(tall * (aspect + pad * 2));
    c.height = Math.round(tall * (1 + pad * 2));
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    g.font = '700 1000px "Antonio Variable", "Arial Narrow", sans-serif';
    const letters = [...w.text];
    const m = letters.map((l) => g.measureText(l));
    const cap = g.measureText('E').actualBoundingBoxAscent;
    const inkOf = (i: number) => m[i].actualBoundingBoxLeft + m[i].actualBoundingBoxRight;
    const ink = letters.reduce((sum, _, i) => sum + inkOf(i), 0);
    const total = aspect * cap;
    const gap = (w.gap ?? 0) * total;
    // letters keep their shape as far as possible: first the spaces give way, then the letters
    const free = total - gap - ink;
    const wantSpace = 0.085 * cap * (letters.length - 1);
    const stretch = Math.min(1.24, Math.max(0.6, (ink + free - wantSpace) / ink));
    const space = (total - gap - ink * stretch) / (letters.length - 1);
    const k = tall / cap;
    const half = letters.length / 2;
    let x = 0;
    letters.forEach((l, i) => {
      const at = pad * tall + (x + m[i].actualBoundingBoxLeft * stretch) * k;
      g.setTransform(k * stretch, 0, 0, k, at, pad * tall + tall);
      g.fillStyle = `rgb(255,${Math.round((255 * i) / Math.max(1, letters.length - 1))},0)`;
      g.fillText(l, 0, 0);
      x += inkOf(i) * stretch + space + (gap && i === half - 1 ? gap : 0);
    });
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE15);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    this.finish(false);
    this.words.set(key, t);
    // a form can ask for many words: forget the oldest
    if (this.words.size > 7) {
      const [old, texture] = this.words.entries().next().value!;
      gl.deleteTexture(texture);
      this.words.delete(old);
    }
    return { t, pad };
  }

  // ---- drawing -------------------------------------------------------------------------------------------------
  private frame = (now: number) => {
    this.raf = 0;
    if (!this.alive || !this.scene || document.hidden) return;
    this.raf = requestAnimationFrame(this.frame);
    const resting = now > this.busyUntil;
    // nobody moves: every second frame is enough for the dust and the water
    this.skip = resting && !this.skip;
    if (this.skip) return;
    const dt = Math.min(0.1, (now - this.last) / 1000 || 0.016);
    this.last = now;
    if (!resting) this.watch(dt);
    const p = this.pointer;
    const ease = 1 - Math.exp(-dt * 3.2);
    p.x += (p.tx - p.x) * ease;
    p.y += (p.ty - p.y) * ease;
    const k = Math.max(this.w / PICTURE.w, this.h / PICTURE.h);
    const view = this.scene({
      time: (now - this.start) / 1000,
      dt,
      w: this.w,
      h: this.h,
      tall: this.tall,
      px: p.x,
      py: p.y,
      reach: (z) => ((this.w / 2) * z) / (ROOMS.door.lens * k),
      top: (z, room) => (((this.h / 2 / k) + (ROOMS[room].vp[1] - PICTURE.h / 2)) * z) / ROOMS[room].lens,
      floor: (z, room) => this.h / 2 + (ROOMS[room].vp[1] - PICTURE.h / 2 + (ROOMS[room].eye * ROOMS[room].lens) / z) * k,
      ready: (name) => this.textures.has(name),
    });
    const visible = !!view && this.textures.has(view.room);
    if (visible !== this.shown) {
      this.shown = visible;
      this.onDraw?.(visible);
    }
    if (view && visible) this.draw(view, (now - this.start) / 1000, k);
    else if (view) void this.load(view.room);
  };

  private draw(v: View, time: number, k: number) {
    const gl = this.gl;
    const room = ROOMS[v.room];
    const next = v.next && this.textures.has(v.next) ? ROOMS[v.next] : undefined;
    if (v.next && !next) void this.load(v.next);
    const a = box(room);
    const b = next ? box(next) : a;
    const s = this.scale;
    const D = depthOf(room);
    // one camera: its horizon glides from this room's to the next one's
    const t = next ? smooth(0.25, 1, v.z / D) : 0;
    const vx = room.vp[0] + ((next ?? room).vp[0] - room.vp[0]) * t;
    const vy = room.vp[1] + ((next ?? room).vp[1] - room.vp[1]) * t;
    const zoom = v.zoom ?? 1;
    const focal = room.lens * k * s * zoom;
    const centre = [(this.w / 2 - (v.left ?? 0) + (this.tall ? 0 : (vx - PICTURE.w / 2) * k)) * s, (this.h / 2 - (vy - PICTURE.h / 2) * k * zoom + (v.rise ?? 0)) * s];
    const cam = [v.x ?? 0, v.y ?? 0, v.z];
    const look = [v.yaw ?? 0, v.pitch ?? 0];

    gl.disable(gl.BLEND);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const m = this.main;
    gl.useProgram(m.program);
    gl.bindVertexArray(this.vao.full);
    const set = (name: string, value: number | ArrayLike<number>) => this.set(m, name, value);
    set('uRes', [this.canvas.width, this.canvas.height]);
    set('uFocal', [focal, focal]);
    set('uCentre', centre);
    set('uTime', time % 1000);
    set('uCam', cam);
    set('uLook', look);
    set('uA0', a.a);
    set('uA1', [...a.b, 1]);
    set('uA2', a.c);
    set('uB0', b.a);
    // through the street door the floors join; from room to room the next one waits closer than it is, so its picture fills the opening
    set('uB1', [...b.b, !next ? 0 : v.room === 'door' ? next.eye / room.eye : 0.42]);
    set('uB2', b.c);
    const crop = this.tall ? [TALL.x, 0, TALL.w, PICTURE.h] : [0, 0, PICTURE.w, PICTURE.h];
    set('uAT', crop);
    set('uBT', crop);
    set('uLA', room.light);
    set('uLB', (next ?? room).light);
    set('uWet', [room.water, next?.water ?? 0]);
    set('uMirror', room.mirror);
    set('uDim', [room.dim ?? 1, next?.dim ?? 1]);
    set('uDoor', v.room === 'door' ? 1 : 0);
    set('uOpen', v.open ?? (v.room === 'door' ? 0.56 : 0));
    const doors = doorsOf(room);
    set('uLeaf', doors.leaf);
    set('uBar', doors.handle);
    set('uPass', v.pass ?? 0);
    set('uExpo', v.exposure ?? 1);
    set('uVig', v.vignette ?? 0.34);
    set('uFlash', v.flash ?? [0, 0, 0, 0]);
    this.bind(0, this.textures.get(v.room), 'uA');
    this.bind(1, next && this.textures.get(v.next!), 'uB');
    this.bind(3, this.wordTo(v.word, 'A'), 'uWA');
    this.bind(4, this.wordTo(v.nextWord, 'B'), 'uWB');
    this.bind(5, this.textures.get('onyx'), 'uOnyx');
    this.bind(6, this.textures.get('leaf-left'), 'uLeafL');
    this.bind(7, this.textures.get('leaf-right'), 'uLeafR');
    const here = this.stand(v.figure, room, 2, '');
    this.stand(next && v.nextFigure, next ?? room, 8, 'N');
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const dust = here && this.dust.get(here.who);
    if (here && dust && here.p[1] > 0.01 && here.p[1] < 1.42) {
      const q = this.bodyP;
      gl.useProgram(q.program);
      gl.bindVertexArray(dust.vao);
      for (const [n, value] of [['uRes', [this.canvas.width, this.canvas.height]], ['uFocal', [focal, focal]], ['uCentre', centre], ['uCam', cam], ['uLook', look], ['uManBox', here.box], ['uManP', here.p], ['uTime', time], ['uDpr', s], ['uWind', v.figure?.wind ?? 0], ['uGlow', room.light]] as const) this.set(q, n, value);
      gl.drawArrays(gl.POINTS, 0, dust.count);
    }
    const many = v.air ?? 1;
    if (many > 0) {
      const q = this.airP;
      const L = t > 0.5 && next ? next.light : room.light;
      gl.useProgram(q.program);
      gl.bindVertexArray(this.vao.air);
      for (const [n, value] of [['uRes', [this.canvas.width, this.canvas.height]], ['uFocal', [focal, focal]], ['uCentre', centre], ['uCam', cam], ['uTime', time], ['uDpr', s], ['uMany', many * (this.tall ? 0.55 : 1)], ['uTint', [0.35 + L[0] * 0.65, 0.3 + L[1] * 0.7, 0.22 + L[2] * 0.78].map((c) => c * 0.8)]] as const) this.set(q, n, value);
      gl.drawArrays(gl.POINTS, 0, 420);
    }
  }

  /** Put somebody on the floor of a room. */
  private stand(f: Figure | undefined | false, room: (typeof ROOMS)[RoomId], unit: number, slot: '' | 'N') {
    if (f && !this.textures.has(f.who)) void this.load(f.who);
    const there = f && this.textures.has(f.who) ? f : undefined;
    const m = this.main;
    if (!there) {
      this.set(m, `uManBox${slot}`, [0, 0, 1, 1]);
      this.set(m, `uManP${slot}`, [0, 9, 0]);
      this.bind(unit, undefined, `uMan${slot}`);
      return undefined;
    }
    const k = FIGURES[there.who];
    const wide = (k.metres * k.w) / k.h;
    const x = there.x ?? 0;
    const box = [x - wide * k.middle, -room.eye - k.foot, x + wide * (1 - k.middle), -room.eye + k.metres - k.foot];
    const p = [there.z, there.dust ?? 0, there.light ?? 1];
    this.set(m, `uManBox${slot}`, box);
    this.set(m, `uManP${slot}`, p);
    this.bind(unit, this.textures.get(there.who), `uMan${slot}`);
    return { who: there.who, box, p };
  }

  private wordTo(w: Word | undefined, slot: 'A' | 'B') {
    if (!w || (w.show ?? 1) <= 0.001) {
      this.set(this.main, `uWP${slot}`, [0, 0, 0, 0]);
      this.set(this.main, `uWB${slot}`, [0, 0, 1, 1]);
      return undefined;
    }
    const { t, pad } = this.word(w);
    const p = pad * w.height;
    this.set(this.main, `uWB${slot}`, [-w.width / 2 - p, w.base - p, w.width / 2 + p, w.base + w.height + p]);
    this.set(this.main, `uWP${slot}`, [w.z, w.light, w.show ?? 1, w.thick ?? 0.34]);
    return t;
  }

  // ---- housekeeping ---------------------------------------------------------------------------------------------
  private most() {
    const dpr = window.devicePixelRatio || 1;
    return this.tall ? Math.min(dpr, 2) : Math.min(dpr, 1.5);
  }
  private least() {
    return Math.min(this.most(), this.tall ? 1.4 : 0.85);
  }
  /**
   * Before the curtain goes up: draw a real picture out of sight, time it, and choose the
   * sharpest resolution at which this device has time left in every frame.
   */
  tune(view: View) {
    if (!this.textures.has(view.room)) return;
    const gl = this.gl;
    const pixel = new Uint8Array(4);
    const once = () => {
      const t = performance.now();
      this.draw(view, 1, Math.max(this.w / PICTURE.w, this.h / PICTURE.h));
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return performance.now() - t;
    };
    once();
    const ms = Math.min(once(), once(), once());
    this.scale = Math.max(this.least(), Math.min(this.most(), this.scale * Math.sqrt(9 / Math.max(ms, 0.5))));
    this.resize();
  }
  /** If the device cannot keep up, draw fewer pixels. Never so few that it looks soft. */
  private watch(dt: number) {
    this.count++;
    if (dt > 0.026) this.slow++;
    if (this.count < 45) return;
    const least = this.least();
    if (this.slow > 24 && this.scale > least) {
      this.scale = Math.max(least, this.scale * 0.82);
      this.resize();
    }
    this.count = 0;
    this.slow = 0;
  }
  private resize = () => {
    const c = this.canvas;
    if (this.tall !== upright()) {
      // the phone was turned: other pictures, and letters cut to another width
      this.tall = !this.tall;
      this.scale = this.most();
      for (const name of [...this.textures.keys()]) {
        if (name === 'onyx' || name.startsWith('leaf')) continue;
        this.gl.deleteTexture(this.textures.get(name)!);
        this.textures.delete(name);
        this.loading.delete(name);
      }
      this.dust.clear();
    }
    const box_ = c.getBoundingClientRect();
    this.w = Math.max(1, box_.width || innerWidth);
    this.h = Math.max(1, box_.height || innerHeight);
    const w = Math.round(this.w * this.scale);
    const h = Math.round(this.h * this.scale);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    this.touch();
  };
  /** Something moves: draw every frame for a while. */
  touch = () => {
    this.busyUntil = performance.now() + 2600;
  };
  private point = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    this.pointer.tx = (e.clientX / innerWidth) * 2 - 1;
    this.pointer.ty = (e.clientY / innerHeight) * 2 - 1;
    this.touch();
  };
  private rest: { g: number; b: number } | null = null;
  private tilt = (e: DeviceOrientationEvent) => {
    if (e.gamma === null || e.beta === null) return;
    // the way the phone is held becomes the middle, slowly
    this.rest ??= { g: e.gamma, b: e.beta };
    this.rest.g += (e.gamma - this.rest.g) * 0.01;
    this.rest.b += (e.beta - this.rest.b) * 0.01;
    const lim = (v: number) => Math.max(-1, Math.min(1, v));
    this.pointer.tx = lim((e.gamma - this.rest.g) / 22);
    this.pointer.ty = lim((e.beta - this.rest.b) / 22);
  };
  private see = () => {
    if (!document.hidden && this.scene && !this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  };
  private lost = (e: Event) => {
    e.preventDefault();
    this.alive = false;
    this.onDraw?.(false);
    this.onLost?.();
  };

  private link(vert: string, frag: string): Program {
    const gl = this.gl;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
      gl.attachShader(program, sh);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program');
    const u: Uniforms = {};
    const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(program, i)!;
      u[info.name] = [gl.getUniformLocation(program, info.name)!, info.type];
    }
    return { program, u };
  }
  private set(p: Program, name: string, v: number | ArrayLike<number>) {
    const u = p.u[name];
    if (!u) return;
    const gl = this.gl;
    if (typeof v === 'number') return u[1] === gl.SAMPLER_2D ? gl.uniform1i(u[0], v) : gl.uniform1f(u[0], v);
    const list = v as Float32List;
    if (v.length === 2) gl.uniform2fv(u[0], list);
    else if (v.length === 3) gl.uniform3fv(u[0], list);
    else gl.uniform4fv(u[0], list);
  }
  private bind(unit: number, t: WebGLTexture | undefined | false, name: string) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t || this.empty);
    this.set(this.main, name, unit);
  }
  private attribute(p: WebGLProgram, name: string, data: Float32Array, size: number) {
    const gl = this.gl;
    const at = gl.getAttribLocation(p, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data as Float32Array<ArrayBuffer>, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
  }
  private texture(data: Uint8Array, w: number, h: number) {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE15);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data as Uint8Array<ArrayBuffer>);
    this.finish(false);
    return t;
  }
  private finish(repeat: boolean) {
    const gl = this.gl;
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = repeat ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  }
}
