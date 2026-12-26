import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Globe, REGIONS, at } from './globe.ts';
import type { RegionId } from './globe.ts';
import { City, SPOTS } from './city.ts';
import type { DistrictId, Winter } from '../sim/city.ts';

export type View = 'globe' | 'city';
export type OceanId = 'warm' | 'sink' | 'deep';
export const OCEAN: Record<OceanId, { text: string; at: [number, number, number] }> = {
  warm: { text: 'Warm water flows north', at: [-41, 40.5, 1.02] },
  sink: { text: 'It cools and sinks', at: [9, 72.5, 1.02] },
  deep: { text: 'Cold water returns in the deep', at: [-29, 0, 1] },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export class Stage {
  view: View = 'globe';
  globe = new Globe();
  city: City | null = null;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private pass: RenderPass;
  private bloom: UnrealBloomPass;
  private cam = new THREE.PerspectiveCamera(32, 1, 0.05, 900);
  private controls: OrbitControls;
  private flight: { t: number; dur: number; eye0: THREE.Vector3; look0: THREE.Vector3; eye1: THREE.Vector3; look1: THREE.Vector3; arc: boolean; done?: () => void } | null = null;
  private shift = { x: 0, y: 0, tx: 0, ty: 0 };
  private last = performance.now(); private slow = 0; private settled = performance.now() + 5000; private ratio = Math.min(devicePixelRatio, 2);
  private moved = 0;
  onFrame: ((dt: number) => void)[] = [];
  onPick: (d: DistrictId) => void = () => {};
  frames = 0;
  private canvas: HTMLCanvasElement;
  private veil: HTMLElement;

  constructor(canvas: HTMLCanvasElement, veil: HTMLElement) {
    this.canvas = canvas; this.veil = veil;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    this.pass = new RenderPass(this.globe.scene, this.cam); this.composer.addPass(this.pass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.5, 0.95); this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.controls = new OrbitControls(this.cam, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.06, enablePan: false, rotateSpeed: 0.55 });
    this.controls.addEventListener('start', () => { this.flight = null; });
    let sx = 0, sy = 0;
    canvas.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
    canvas.addEventListener('pointerup', (e) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) < 5) this.pick(e); });
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
    this.globeLimits(); this.cam.position.copy(at(-34, 22, 4.6)); this.controls.target.set(0, 0, 0);
    this.resize(); this.renderer.setAnimationLoop(() => this.tick());
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!; if (!w || !h) return;
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h);
    this.cam.aspect = w / h; this.cam.fov = w / h < 0.9 ? 50 : 32; this.applyShift();
  }
  /** Moves the picture away from a panel. Fractions of the screen, positive x moves it right. */
  offset(x: number, y = 0): void { this.shift.tx = x; this.shift.ty = y; }
  private applyShift(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    // Beside a panel in a squarer window, the globe shrinks to the width that is left.
    this.cam.zoom = this.view === 'globe' && w > 900 ? Math.min(1, w / h / 1.7) : 1;
    this.cam.setViewOffset(w, h, -this.shift.x * w, -this.shift.y * h, w, h); this.cam.updateProjectionMatrix();
  }
  private globeLimits(): void { Object.assign(this.controls, { minDistance: 1.7, maxDistance: 6.5, minPolarAngle: 0.25, maxPolarAngle: 2.6 }); this.cam.near = 0.05; }
  private cityLimits(): void { Object.assign(this.controls, { minDistance: 14, maxDistance: 270, minPolarAngle: 0.35, maxPolarAngle: 1.5 }); this.cam.near = 0.5; }

  private fly(eye: THREE.Vector3, look: THREE.Vector3, dur: number, arc = false): Promise<void> {
    this.flight?.done?.();
    return new Promise((done) => {
      if (calm) dur = 0.01;
      this.flight = { t: 0, dur, eye0: this.cam.position.clone(), look0: this.controls.target.clone(), eye1: eye, look1: look, arc, done };
    });
  }
  async toGlobe(lon = -30, lat = 30, dist = 4.4, dur = 2.2): Promise<void> {
    if (this.view === 'city') {
      await this.whiteout(() => { this.view = 'globe'; this.applyShift(); this.globeLimits(); this.cam.position.copy(at(6, 52, 1.9)); this.controls.target.set(0, 0, 0); this.pass.scene = this.globe.scene; this.bloom.strength = 0.2; });
    }
    await this.fly(at(lon, lat, this.cam.aspect < 0.9 ? Math.min(6, dist * 1.25) : dist), new THREE.Vector3(), dur, true);
  }
  region(id: RegionId, dist = 3.1): Promise<void> { const r = REGIONS[id]; return this.toGlobe(r.lon - 6, r.lat - 14, dist, 1.8); }

  async toCity(w: Winter): Promise<void> {
    this.city ??= new City(); this.settled = performance.now() + 6000; this.slow = 0;
    this.city.setWinter(w);
    if (this.view === 'globe') {
      void this.fly(at(7.6, 55, 1.72), new THREE.Vector3(), 1.7, true);
      await new Promise((r) => setTimeout(r, calm ? 0 : 1050));
      await this.whiteout(() => { this.view = 'city'; this.applyShift(); this.cityLimits(); this.cam.position.set(14, 190, 90); this.controls.target.set(14, 0, -20); this.pass.scene = this.city!.scene; this.bloom.strength = 0.3; });
    }
    await this.overview(2.6);
  }
  overview(dur = 1.8): Promise<void> {
    const tall = this.cam.aspect < 0.9;
    return this.fly(tall ? new THREE.Vector3(10, 92, 178) : new THREE.Vector3(-2, 84, 196), new THREE.Vector3(12, 4, -2), dur);
  }
  street(d: DistrictId): Promise<void> { const s = SPOTS[d].street; return this.fly(s.eye.clone(), s.look.clone(), 2); }

  private async whiteout(swap: () => void): Promise<void> {
    this.flight?.done?.(); 
    this.veil.classList.add('on'); await new Promise((r) => setTimeout(r, calm ? 60 : 620));
    this.flight = null; swap(); this.controls.update();
    await new Promise((r) => setTimeout(r, 120)); this.veil.classList.remove('on');
  }

  private pick(e: PointerEvent): void {
    if (this.view !== 'city' || !this.city) return;
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.cam);
    const hit = ray.intersectObjects(this.city.picks)[0]; if (hit) this.onPick(hit.object.userData.district as DistrictId);
  }

  /** Screen position of a labelled point, or null when it is behind the globe or the camera. */
  project(kind: 'region' | 'district' | 'ocean', id: string): { x: number; y: number } | null {
    const world = kind !== 'district';
    if (world !== (this.view === 'globe')) return null;
    const p = kind === 'region' ? this.globe.anchor(id as RegionId) : kind === 'ocean' ? at(...OCEAN[id as OceanId].at) : SPOTS[id as DistrictId].label.clone();
    if (world) { const n = p.clone().normalize(); if (n.dot(this.cam.position.clone().sub(n).normalize()) < 0.08) return null; }
    const v = p.project(this.cam); if (v.z > 1) return null;
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h };
  }

  private tick(): void {
    const now = performance.now(), real = (now - this.last) / 1000, dt = Math.min(0.05, real); this.last = now; this.frames++;
    if (this.flight) {
      const f = this.flight; f.t = Math.min(1, f.t + dt / f.dur); const k = ease(f.t);
      if (f.arc) {
        const a = f.eye0.clone().normalize(), b = f.eye1.clone().normalize(), q = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(a, b), k);
        this.cam.position.copy(a.applyQuaternion(q)).multiplyScalar(THREE.MathUtils.lerp(f.eye0.length(), f.eye1.length(), k));
      } else this.cam.position.lerpVectors(f.eye0, f.eye1, k);
      this.controls.target.lerpVectors(f.look0, f.look1, k); this.cam.lookAt(this.controls.target);
      if (f.t >= 1) { this.flight = null; f.done?.(); }
    } else {
      if (this.view === 'globe' && !calm) { this.moved += dt; this.cam.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(this.moved * 0.16) * dt * 0.018); }
      this.controls.update();
    }
    const s = this.shift, k = 1 - Math.exp(-dt * 4);
    if (Math.abs(s.tx - s.x) + Math.abs(s.ty - s.y) > 0.0005) { s.x += (s.tx - s.x) * k; s.y += (s.ty - s.y) * k; this.applyShift(); }
    if (this.view === 'globe') this.globe.update(dt, this.cam); else this.city?.update(dt);
    this.onFrame.forEach((f) => f(dt));
    this.composer.render(dt);
    // Weak laptops get fewer pixels before they get fewer frames.
    if (!document.hidden && real < 0.5 && now > this.settled) { this.slow = this.slow * 0.97 + (real > 0.026 ? 0.03 : 0); if (this.slow > 0.85 && this.ratio > 0.8) { this.ratio = Math.max(0.75, this.ratio * 0.8); this.slow = 0; this.settled = now + 3000; this.resize(); } }
  }
}
