// The stage: renderer, camera, sky, swarms and pointer. It has no clock; the host calls frame().
import * as THREE from 'three';
import { FigureStore, type Tier } from './figures';
import { Swarm } from './swarm';
import { Sky } from './sky';
import { Post, type PostLook } from './post';

export type StageOptions = {
  canvas: HTMLCanvasElement;
  /** Where the .swm files and figures.json live. */
  base?: string;
  tier?: Tier;
  maxDpr?: number;
  sky?: boolean | { count?: number };
  fov?: number;
  distance?: number;
  /** Bloom and tone mapping. Off: the canvas is transparent and the page background shows. */
  post?: boolean | Partial<PostLook>;
};

/** A phone, a weak machine or a slow line gets the small tier. */
export function pickTier(): Tier {
  if (typeof window === 'undefined') return '32k';
  const small = window.matchMedia('(max-width: 800px), (pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  // Network Information API (Chromium only): 3G or slower, or under ~2.5 Mbit/s. The large
  // tier is four times the bytes per figure.
  const line = (navigator as unknown as { connection?: { effectiveType?: string; downlink?: number } }).connection;
  const slow = !!line && (/^(slow-2g|2g|3g)$/.test(line.effectiveType ?? '') || (typeof line.downlink === 'number' && line.downlink < 2.5));
  return small || cores <= 4 || slow ? '32k' : '131k';
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly store: FigureStore;
  readonly sky: Sky | null;
  readonly post: Post | null;
  readonly swarms: Swarm[] = [];
  /** Pointer in -1..1, y up. */
  readonly pointer = new THREE.Vector2(0, 0);
  pointerActive = false;
  /** Pixels per world unit at distance 1. */
  px = 1000;
  private canvas: HTMLCanvasElement;
  private maxDpr: number;
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private hit = new THREE.Vector3();
  private off: (() => void)[] = [];

  constructor(opts: StageOptions) {
    this.canvas = opts.canvas;
    this.maxDpr = opts.maxDpr ?? 2;
    this.renderer = new THREE.WebGLRenderer({ canvas: opts.canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.camera = new THREE.PerspectiveCamera(opts.fov ?? 35, 1, 0.1, 400);
    this.camera.position.set(0, 0, opts.distance ?? 6);
    this.store = new FigureStore({ tier: opts.tier ?? pickTier(), base: opts.base });
    this.sky = opts.sky === false ? null : new Sky(typeof opts.sky === 'object' ? opts.sky : { count: this.store.tier === '32k' ? 2200 : 5200 });
    if (this.sky) this.scene.add(this.sky.object);
    this.post = opts.post === false ? null : new Post(this.renderer, typeof opts.post === 'object' ? opts.post : {});
    if (this.post && this.store.tier === '32k') this.post.look.bloom *= 0.8;
    this.resize();

    const move = (e: PointerEvent) => {
      const r = this.canvas.getBoundingClientRect();
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
      this.pointerActive = e.pointerType !== 'touch' || e.buttons > 0;
    };
    const leave = () => (this.pointerActive = false);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', move, { passive: true });
    const up = (e: PointerEvent) => e.pointerType === 'touch' && leave();
    window.addEventListener('pointerup', up, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    this.off.push(
      () => window.removeEventListener('pointermove', move),
      () => window.removeEventListener('pointerdown', move),
      () => window.removeEventListener('pointerup', up),
      () => document.documentElement.removeEventListener('pointerleave', leave),
    );
  }

  addSwarm(opts: { seed?: number; initial?: string; store?: FigureStore } = {}) {
    const s = new Swarm(opts.store ?? this.store, { seed: opts.seed ?? this.swarms.length + 1, initial: opts.initial, renderOrder: 1 + this.swarms.length * 2 });
    this.swarms.push(s);
    this.scene.add(s.object);
    return s;
  }

  /** World point under the pointer on the plane that faces the camera through `through`. */
  pointAt(through: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 | null {
    this.camera.getWorldDirection(this.plane.normal).negate();
    this.plane.constant = -this.plane.normal.dot(through);
    this.ray.setFromCamera(this.pointer, this.camera);
    return this.ray.ray.intersectPlane(this.plane, out);
  }

  /** A click: a ring through every swarm from the point under the pointer. */
  pulse(strength = 1) {
    for (const s of this.swarms) {
      const p = this.pointAt(s.anchor, this.hit);
      if (p) s.pulse(p, strength);
    }
  }

  /** A world point in CSS pixels of the canvas (x right, y down), and whether it is in front. */
  toScreen(world: THREE.Vector3, out = { x: 0, y: 0, visible: true }) {
    const v = _t.copy(world).project(this.camera);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    out.x = (v.x * 0.5 + 0.5) * w;
    out.y = (-v.y * 0.5 + 0.5) * h;
    out.visible = v.z < 1;
    return out;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.px = (h * dpr) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.post?.resize(Math.round(w * dpr), Math.round(h * dpr));
  }

  /** World width and height visible at the distance of the origin. */
  view() {
    const h = 2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.length();
    return { width: h * this.camera.aspect, height: h };
  }

  frame(time: number, dt: number) {
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(this.pointer, this.camera);
    for (const s of this.swarms) {
      const hit = this.pointerActive ? this.pointAt(s.anchor, this.hit) : null;
      s.setPointer(this.ray.ray.origin, this.ray.ray.direction, hit, this.pointerActive ? 1 : 0);
      s.attention.set(this.pointerActive ? this.pointer.x : 0, this.pointerActive ? this.pointer.y : 0);
      s.update(time, dt, this.px);
    }
    this.sky?.update(time, dt, this.px);
    if (this.post) this.post.render(this.scene, this.camera, time);
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    for (const f of this.off) f();
    for (const s of this.swarms) s.dispose();
    this.sky?.dispose();
    this.post?.dispose();
    this.renderer.dispose();
  }
}

const _t = new THREE.Vector3();
