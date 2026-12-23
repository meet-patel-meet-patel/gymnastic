import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ROTATION_END_DEG, STATURE_M, TOTAL_VIEWS } from '@/content/hero';
import { pad2 } from './HeroHud';

gsap.registerPlugin(ScrollTrigger);

type El<T> = RefObject<T | null>;

export interface AthleteSceneRefs {
  root: El<HTMLElement>;
  pin: El<HTMLDivElement>;
  canvasHost: El<HTMLDivElement>;
  top: El<HTMLDivElement>;
  tick: El<HTMLDivElement>;
  spin: El<SVGGElement>;
  loader: El<HTMLDivElement>;
  cur: El<HTMLSpanElement>;
  az: El<HTMLSpanElement>;
  scrollCue: El<HTMLDivElement>;
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat) => {
      if (!mat) return;
      for (const k of Object.keys(mat)) {
        const v = (mat as unknown as Record<string, unknown>)[k];
        if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
      }
      mat.dispose();
    });
  });
}

/**
 * three.js athlete scene + GSAP intro + ScrollTrigger-driven turntable.
 * The intro waits for both the model and `play` (the site preloader releasing).
 * Returns `failed` when WebGL or the model is unavailable (typography-only fallback).
 */
export function useAthleteScene({ modelUrl, play, refs }: { modelUrl: string; play: boolean; refs: AthleteSceneRefs }) {
  const [failed, setFailed] = useState(false);
  const playRef = useRef(play);
  const tryStartRef = useRef<() => void>(() => {});

  useEffect(() => {
    playRef.current = play;
    if (play) tryStartRef.current();
  }, [play]);

  useEffect(() => {
    const root = refs.root.current!;
    const pin = refs.pin.current!;
    // The canvas is created here (not in JSX) so every effect run owns a fresh WebGL context —
    // React StrictMode mounts twice and a context that was force-lost cannot be reused.
    const canvas = document.createElement('canvas');
    canvas.className = 'ossa-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    refs.canvasHost.current!.appendChild(canvas);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let alive = true;
    let visible = true;
    let loaded = false;
    let started = false;
    let renderer: THREE.WebGLRenderer | null = null;
    let model: THREE.Object3D | null = null;
    let floor: THREE.Mesh | null = null;
    let readyTimeout = 0;

    const reveal = () => root.setAttribute('data-ready', '');
    const hideLoader = () => {
      if (refs.loader.current) refs.loader.current.style.display = 'none';
    };

    // Shared mutable animation state (no React re-renders in the hot path).
    const S = { target: 0, current: 0, introScale: reduced ? 1 : 0.03, introYaw: reduced ? 0 : -0.5, stage: 1, azLast: -1, idle: 0, away: false };

    const ctx = gsap.context(() => {}, root);

    // ── scene ────────────────────────────────────────────────────────────────
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (e) {
      console.warn('[OssaHero] WebGL unavailable — showing typography only.', e);
      setFailed(true);
      reveal();
      hideLoader();
      return () => {
        ctx.revert();
        canvas.remove();
      };
    }
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap was removed in recent three releases

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.24;

    const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 40);

    // Cinematic lighting: warm key (upper-left, front) · cool green rim (back-right) · low warm fill.
    const key = new THREE.DirectionalLight(0xffe3c6, 2.6);
    key.position.set(-2.0, 3.3, 2.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.7, bottom: -1.3, near: 0.5, far: 9 });
    key.shadow.intensity = 0.85;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.012;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fb9a9, 2.1);
    rim.position.set(2.6, 1.6, -2.3);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0x7a6a55, 0.35);
    fill.position.set(2, 0.4, 2);
    scene.add(fill);

    // stage → (scale about model centre) ; yaw → (turntable rotation)
    const stage = new THREE.Group();
    const yaw = new THREE.Group();
    stage.add(yaw);
    scene.add(stage);
    stage.scale.setScalar(S.introScale);

    // ── layout / camera fit ──────────────────────────────────────────────────
    let modelH = STATURE_M;
    const fit = () => {
      const w = Math.max(1, pin.clientWidth);
      const h = Math.max(1, pin.clientHeight);
      renderer!.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer!.setSize(w, h, false);
      const aspect = w / h;
      camera.aspect = aspect;

      const frac = aspect < 0.7 ? 0.62 : aspect < 1.05 ? 0.72 : 0.8; // share of viewport height the athlete fills
      const topH = refs.top.current?.offsetHeight ?? 72;
      const tickH = refs.tick.current?.offsetHeight ?? 44;
      const cyPx = (topH - tickH) / 2; // keep the figure centred between header and ticker
      const visH = modelH / frac;
      const dist = visH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      const camY = (cyPx / h) * visH;
      camera.position.set(0, camY, dist);
      camera.lookAt(0, camY, 0);
      camera.near = Math.max(0.1, dist - 3);
      camera.far = dist + 6;
      camera.updateProjectionMatrix();

      root.style.setProperty('--fig', `${Math.round(frac * h)}px`);
      root.style.setProperty('--fig-cy', `${Math.round(cyPx)}px`);
      renderer!.render(scene, camera);
    };

    // ── intro (GSAP) ─────────────────────────────────────────────────────────
    const q = (s: string) => gsap.utils.toArray<HTMLElement>(s, root);
    const startIntro = () => {
      window.clearTimeout(readyTimeout);
      const run = () => {
        if (!alive) return;
        reveal();
        ScrollTrigger.refresh();
        if (reduced) {
          gsap.set(refs.loader.current, { autoAlpha: 0 });
          return;
        }
        ctx.add(() => {
          gsap
            .timeline({ defaults: { ease: 'power3.out' } })
            .to(refs.loader.current, { autoAlpha: 0, duration: 0.35, ease: 'power1.out' }, 0)
            // rings draw in around the (still tiny) athlete
            .from(q("[data-r='rings']"), { opacity: 0, scale: 0.9, duration: 2.4, ease: 'power2.out', transformOrigin: '50% 50%' }, 0.1)
            // athlete: emerges from the exact centre at tiny scale, then expands
            .to(S, { introScale: 1, duration: 2.9, ease: 'power4.inOut' }, 0.15)
            .to(S, { introYaw: 0, duration: 3.2, ease: 'power3.out' }, 0.15)
            // BONE rises beneath/around him
            .fromTo(q('.ossa-type--back .ossa-ch'), { yPercent: 16, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1.5, stagger: 0.09 }, 0.9)
            .fromTo(q('.ossa-type--front .ossa-ch'), { yPercent: 16, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1.5, stagger: 0.09 }, 0.9)
            .fromTo(q('.ossa-lead'), { xPercent: -6, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 1.4 }, 1.7)
            // explicit from/to values: reading "current" opacity mid-transition would capture a wrong end value
            .fromTo(q('.ossa-r'), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 1.1, stagger: 0.07, clearProps: 'opacity,transform' }, 1.9);
        });
      };
      // wait (briefly) for web fonts so the type doesn't pop after the reveal
      const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
      if (fonts?.ready) Promise.race([fonts.ready, new Promise((r) => setTimeout(r, 1200))]).then(run);
      else run();
    };
    tryStartRef.current = () => {
      if (!alive || started || !loaded || !playRef.current) return;
      started = true;
      startIntro();
    };
    // never leave the page blank if loading stalls
    readyTimeout = window.setTimeout(() => {
      if (!root.hasAttribute('data-ready')) reveal();
    }, 15000);

    // ── load model ───────────────────────────────────────────────────────────
    new GLTFLoader().load(
      modelUrl,
      (gltf) => {
        if (!alive) {
          disposeTree(gltf.scene);
          return;
        }
        model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const centre = box.getCenter(new THREE.Vector3());
        modelH = size.y;
        model.position.sub(centre); // pivot = geometric centre → scales out of the exact hero centre
        yaw.add(model);

        const aniso = Math.min(8, renderer!.capabilities.getMaxAnisotropy());
        model.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = m.name !== 'Hair';
          m.receiveShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            for (const k of Object.keys(mat)) {
              const v = (mat as unknown as Record<string, unknown>)[k];
              if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).anisotropy = aniso;
            }
          });
        });

        // transparent shadow catcher under the feet (inside `stage`, so it scales with the athlete)
        const shadowMat = new THREE.ShadowMaterial({ opacity: 0.5 });
        // fade the cast shadow out with distance from the feet so it never streaks across the HUD
        shadowMat.onBeforeCompile = (sh) => {
          sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vFloorPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloorPos = position;');
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vFloorPos;')
            .replace(
              'gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );',
              'float floorFade = 1.0 - smoothstep(0.18, 1.05, length(vFloorPos.xy));\n\tgl_FragColor = vec4( color, opacity * floorFade * ( 1.0 - getShadowMask() ) );',
            );
        };
        floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), shadowMat);
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = -size.y / 2 + 0.003;
        floor.receiveShadow = true;
        stage.add(floor);

        fit();
        refs.loader.current?.style.setProperty('--p', '1');
        loaded = true;
        tryStartRef.current();
      },
      (e) => {
        if (e.total) refs.loader.current?.style.setProperty('--p', String(Math.min(1, e.loaded / e.total)));
      },
      (err) => {
        console.warn('[OssaHero] Could not load the athlete model:', err);
        if (!alive) return;
        setFailed(true);
        hideLoader();
        reveal();
      },
    );

    // ── scroll → rotation ────────────────────────────────────────────────────
    const st = ScrollTrigger.create({
      trigger: root,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        S.target = self.progress;
      },
      onRefresh: (self) => {
        S.target = self.progress;
      },
    });

    // ── render loop (shared GSAP ticker) ─────────────────────────────────────
    let last = performance.now();
    const tickerFn = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible || !renderer) return;

      const k = reduced ? 1 : 1 - Math.exp(-dt * 6.5); // damped follow → cinematic inertia, fully reversible
      S.current += (S.target - S.current) * k;
      if (Math.abs(S.target - S.current) < 1e-5) S.current = S.target;

      const yawDeg = S.current * ROTATION_END_DEG;
      yaw.rotation.y = THREE.MathUtils.degToRad(yawDeg) + S.introYaw;
      stage.scale.setScalar(Math.max(0.0001, S.introScale));

      if (!reduced) S.idle += dt * 1.4;
      if (refs.spin.current) refs.spin.current.style.transform = `rotate(${(-yawDeg * 0.5 + S.idle).toFixed(2)}deg)`;

      // HUD readouts (touch the DOM only when something changed)
      const az = Math.round(yawDeg) % 360;
      if (az !== S.azLast && refs.az.current) {
        S.azLast = az;
        refs.az.current.textContent = String(az).padStart(3, '0');
      }
      const stageNow = Math.min(TOTAL_VIEWS, Math.floor(S.current * TOTAL_VIEWS - 1e-6) + 1) || 1;
      const cur = refs.cur.current;
      if (stageNow !== S.stage && cur) {
        S.stage = stageNow;
        cur.textContent = pad2(stageNow);
        if (!reduced) gsap.fromTo(cur, { yPercent: 70, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.7, ease: 'power3.out', overwrite: true });
      }
      const away = S.current > 0.03;
      if (away !== S.away) {
        S.away = away;
        if (refs.scrollCue.current) gsap.to(refs.scrollCue.current, { opacity: away ? 0.25 : 1, duration: 0.6, overwrite: 'auto' });
      }

      renderer.render(scene, camera);
    };
    gsap.ticker.add(tickerFn);

    // ── observers & events ───────────────────────────────────────────────────
    const ro = new ResizeObserver(() => {
      fit();
      ScrollTrigger.refresh();
    });
    ro.observe(pin);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting), { threshold: 0 });
    io.observe(root);

    const onLost = (e: Event) => e.preventDefault();
    canvas.addEventListener('webglcontextlost', onLost);

    fit();

    // ── cleanup ──────────────────────────────────────────────────────────────
    return () => {
      alive = false;
      tryStartRef.current = () => {};
      window.clearTimeout(readyTimeout);
      gsap.ticker.remove(tickerFn);
      st.kill();
      ctx.revert();
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      if (model) disposeTree(model);
      if (floor) {
        floor.geometry.dispose();
        (floor.material as THREE.Material).dispose();
      }
      key.shadow.map?.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer = null;
      canvas.remove();
    };
    // refs are stable objects; only a new model URL rebuilds the scene
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelUrl]);

  return { failed };
}
