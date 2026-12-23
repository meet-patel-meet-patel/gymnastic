import {
  ACESFilmicToneMapping,
  AmbientLight,
  DirectionalLight,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ObjectKind } from '@/content/programmes';
import { buildObject, contactShadow, disposeObject, setAnisotropy, type Built } from './objects';

export type StageVariant = 'hero' | 'showcase';

export interface StageOptions {
  variant: StageVariant;
  kind: ObjectKind;
  reduceMotion: boolean;
}

type Phase = 'in' | 'idle' | 'out';

const easeOutBack = (t: number) => {
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const easeInCubic = (t: number) => t * t * t;

/**
 * One renderer, one object at a time. The Stage owns the scene graph, lighting
 * (a procedural studio environment plus warm key and cool rim), pointer drag
 * with inertia, scroll-driven choreography for the hero, and the swap
 * animation between instruments.
 */
export class Stage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(27, 1, 0.1, 80);
  private holder = new Group();
  private built: Built | null = null;
  private shadow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private env: Texture;
  private shadowTex: Texture;

  private raf = 0;
  private last = 0;
  private time = 0;
  private visible = false;
  private disposed = false;

  private phase: Phase = 'in';
  private phaseT = 0;
  private pending: ObjectKind | null = null;
  private kind: ObjectKind;

  private yaw = 0;
  private yawVel = 0;
  private dragging = false;
  private dragId = -1;
  private lastX = 0;
  private pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  private scroll = 0;
  private aspect = 1;
  /** Hero: geometry present, intro released, reveal progress, smoothed turn. */
  private loaded = true;
  private playing = true;
  private reveal = 0;
  private turn = 0;
  private maxAniso = 4;

  constructor(
    private canvas: HTMLCanvasElement,
    private opts: StageOptions,
  ) {
    this.kind = opts.kind;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = opts.variant === 'hero' ? 0 : 1.12;
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    const pmrem = new PMREMGenerator(this.renderer);
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = opts.variant === 'hero' ? 0.16 : 1;

    if (opts.variant === 'hero') {
      // low-key studio: a warm top key, and two rims that carve the silhouette at every turn
      const key = new DirectionalLight(0xffd4a3, 4.2);
      key.position.set(6, 7.5, 3.2);
      const rimL = new DirectionalLight(0xe7bf8c, 3.2);
      rimL.position.set(-7, 3, -4);
      const rimR = new DirectionalLight(0xd8c2a2, 1.6);
      rimR.position.set(7, 1.5, -5);
      const fill = new DirectionalLight(0x8e9aa6, 0.22);
      fill.position.set(-4, 0, 6);
      this.scene.add(key, rimL, rimR, fill, new AmbientLight(0xffffff, 0.03));
    } else {
      const key = new DirectionalLight(0xffe2b8, 2.6);
      key.position.set(4, 5, 6);
      const rim = new DirectionalLight(0xbfd2ff, 1.6);
      rim.position.set(-6, 2, -4);
      this.scene.add(key, rim, new AmbientLight(0xffffff, 0.12));
    }

    this.camera.position.set(0, opts.variant === 'hero' ? 0.4 : 1.5, 12);
    this.camera.lookAt(0, 0, 0);
    this.scene.add(this.holder);

    this.shadowTex = contactShadow();
    this.shadow = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadow);

    this.mount(opts.kind);

    if (opts.variant === 'showcase') {
      canvas.addEventListener('pointerdown', this.onDown);
      canvas.addEventListener('pointermove', this.onMove);
      canvas.addEventListener('pointerup', this.onUp);
      canvas.addEventListener('pointercancel', this.onUp);
    }
  }

  /* ------------------------------------------------------------- lifecycle */
  private mount(kind: ObjectKind): void {
    if (this.built) {
      this.holder.remove(this.built.group);
      disposeObject(this.built.group);
    }
    this.built = buildObject(kind);
    setAnisotropy(this.built.group, this.maxAniso);
    this.holder.add(this.built.group);
    this.kind = kind;
    this.yaw = 0;
    this.yawVel = 0;
    const b = this.built;
    this.shadow.visible = b.grounded && this.opts.variant === 'showcase';
    this.shadow.position.y = b.floor - 0.015;
    this.shadow.scale.setScalar(Math.max(2.4, b.radius * 3.4));
    this.reveal = this.opts.variant === 'hero' && !this.opts.reduceMotion ? 0 : 1;
    this.loaded = !b.ready;
    b.ready
      ?.then(() => {
        if (this.disposed || this.built !== b) return;
        setAnisotropy(b.group, this.maxAniso);
        this.loaded = true;
        this.renderOnce();
      })
      .catch((err: unknown) => console.warn('[OSSA] figure failed to build', err));
  }

  /** Hold the hero reveal until the intro has cleared. */
  setPlay(v: boolean): void {
    this.playing = v;
  }

  setKind(kind: ObjectKind): void {
    if (kind === this.kind && !this.pending) return;
    if (this.opts.reduceMotion) {
      this.mount(kind);
      this.phase = 'idle';
      this.holder.scale.setScalar(1);
      return;
    }
    this.pending = kind;
    if (this.phase !== 'out') {
      this.phase = 'out';
      this.phaseT = 0;
    }
  }

  setScroll(p: number): void {
    this.scroll = p;
  }

  setPointer(nx: number, ny: number): void {
    this.pointer.x = nx;
    this.pointer.y = ny;
  }

  setVisible(v: boolean): void {
    if (this.disposed || v === this.visible) return;
    this.visible = v;
    if (v) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    } else {
      cancelAnimationFrame(this.raf);
    }
  }

  resize(w: number, h: number): void {
    if (this.disposed || w < 2 || h < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, w < 700 ? 1.6 : 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    this.renderOnce();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
    if (this.built) disposeObject(this.built.group);
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
    this.shadowTex.dispose();
    this.env.dispose();
    this.renderer.dispose();
  }

  /* ---------------------------------------------------------- interaction */
  private onDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.dragId = e.pointerId;
    this.lastX = e.clientX;
    this.yawVel = 0;
    this.canvas.setPointerCapture(e.pointerId);
  };
  private onMove = (e: PointerEvent): void => {
    if (!this.dragging || e.pointerId !== this.dragId) return;
    const dx = e.clientX - this.lastX;
    this.lastX = e.clientX;
    this.yaw += dx * 0.011;
    this.yawVel = dx * 0.011;
  };
  private onUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.dragId) return;
    this.dragging = false;
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
  };

  /* ----------------------------------------------------------------- frame */
  private renderOnce(): void {
    this.update(0.016);
    this.renderer.render(this.scene, this.camera);
  }

  private tick = (now: number): void => {
    if (!this.visible || this.disposed) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private update(dt: number): void {
    const b = this.built;
    if (!b) return;
    const calm = this.opts.reduceMotion;
    if (!calm) this.time += dt;

    // swap choreography
    let scale = 1;
    if (this.phase === 'in') {
      this.phaseT = Math.min(1, this.phaseT + dt / 0.95);
      scale = easeOutBack(this.phaseT);
      if (this.phaseT >= 1) this.phase = 'idle';
    } else if (this.phase === 'out') {
      this.phaseT = Math.min(1, this.phaseT + dt / 0.32);
      scale = 1 - easeInCubic(this.phaseT);
      this.yaw += dt * 5 * this.phaseT;
      if (this.phaseT >= 1 && this.pending) {
        this.mount(this.pending);
        this.pending = null;
        this.phase = 'in';
        this.phaseT = 0;
        scale = 0;
      }
    }
    const s = Math.max(0.0001, scale);
    this.holder.scale.setScalar(s);
    this.shadow.material.opacity = Math.min(1, Math.max(0, scale)) * 0.9;

    // pointer ease
    this.pointer.sx = MathUtils.damp(this.pointer.sx, calm ? 0 : this.pointer.x, 3, dt);
    this.pointer.sy = MathUtils.damp(this.pointer.sy, calm ? 0 : this.pointer.y, 3, dt);

    if (this.opts.variant === 'hero') {
      // reveal: the figure grows out of the exact centre of the frame as the light comes up
      if (this.loaded && this.playing && this.reveal < 1) this.reveal = Math.min(1, this.reveal + dt / 2.8);
      const r = this.reveal;
      const grow = r >= 1 ? 1 : 1 - Math.pow(2, -10 * r);
      const light = 1 - Math.pow(1 - r, 3);
      this.renderer.toneMappingExposure = this.loaded ? 0.1 + 0.85 * light : 0;

      // scroll owns the turn: front → three-quarter → side → back, reversible
      const target = -this.scroll * Math.PI;
      this.turn = calm ? target : MathUtils.damp(this.turn, target, 9, dt);
      this.holder.rotation.y = this.turn + (1 - grow) * 0.85 + this.pointer.sx * 0.07;
      this.holder.rotation.x = this.pointer.sy * -0.025;

      // framing: crown near the top, the figure running past the bottom edge (≈110% of the height)
      const viewH = 2 * 12 * Math.tan(MathUtils.degToRad(this.camera.fov / 2));
      const viewW = viewH * this.aspect;
      const portrait = this.aspect < 0.9;
      const SPAN = 3.84; // crown → 0.80 m, model units
      const CROWN = 2.0; // crown above the model origin
      const WIDTH = 2.3; // arms, side to side
      const fit = Math.min(viewH / SPAN, (viewW * (portrait ? 0.96 : 0.8)) / WIDTH);
      const top = portrait ? 0.17 : 0.11;
      b.group.position.y = (viewH * (0.5 - top)) / fit - CROWN;
      this.holder.position.set(0, 0, 0);
      this.holder.scale.setScalar(Math.max(0.0001, fit * grow));
    } else {
      if (!this.dragging) {
        this.yaw += this.yawVel;
        this.yawVel *= Math.pow(0.04, dt);
        if (!calm) this.yaw += dt * 0.28;
      }
      this.holder.rotation.y = b.home.y + this.yaw + this.pointer.sx * 0.12;
      this.holder.rotation.x = b.home.x * 0.5 + this.pointer.sy * -0.06;
      const wide = this.aspect > 1.1;
      const viewH = 2 * 12 * Math.tan(MathUtils.degToRad(this.camera.fov / 2));
      // on desktop the instrument sits right of its canvas centre, clear of the section title
      this.holder.position.x = this.aspect > 0.8 ? viewH * this.aspect * 0.085 : 0;
      this.holder.position.y = wide ? 0 : 0.1;
      const fit = wide ? (this.aspect < 1.5 ? Math.min(1.3, this.aspect) : Math.min(1.05, this.aspect / 1.25)) : Math.min(0.95, this.aspect * 1.2);
      this.holder.scale.multiplyScalar(fit);
    }
    b.update?.(this.time);
  }
}
