// The swarm: one fixed set of particles that takes the shape of figures.
//
// Two layers decide where a particle is:
//   journey   a pair of figures and a mix between them (scroll, or morphTo over time)
//   override  another figure laid over the journey for a while (hover, a click, a state)
// Requests that arrive mid-move are queued and the running move is finished quickly, so
// particles never jump.
import * as THREE from 'three';
import { FigureStore, type Figure, mulberry } from './figures';
import { VERT, FRAG } from './shaders';

export type TravelName = 'swarm' | 'morph' | 'spiral' | 'wipe' | 'rise' | 'fall' | 'burst' | 'burn' | 'melt';
export type Travel = {
  /** 0..0.9: how far apart in time the particles leave. */
  stagger: number;
  /** Who leaves first. */
  mode: 'random' | 'x' | 'y' | 'radial' | 'aux';
  /** Turbulence on the way, in world units. */
  noise: number;
  /** Turns around the vertical axis on the way. */
  spiral: number;
  /** How far the cloud opens on the way. */
  burst: number;
  /** Positive sinks, negative rises on the way. */
  sag: number;
  /** Extra light on the way. */
  glow: number;
  /** 0..1: how much the travelling grains take the accent colour. */
  ember: number;
};

export const TRAVEL: Record<TravelName, Travel> = {
  swarm: { stagger: 0.55, mode: 'random', noise: 0.85, spiral: 0.06, burst: 0.25, sag: 0, glow: 1.0, ember: 0.35 },
  morph: { stagger: 0.12, mode: 'random', noise: 0.07, spiral: 0, burst: 0.03, sag: 0, glow: 0.12, ember: 0.05 },
  spiral: { stagger: 0.4, mode: 'radial', noise: 0.22, spiral: 0.55, burst: 0.3, sag: 0, glow: 0.9, ember: 0.3 },
  wipe: { stagger: 0.72, mode: 'x', noise: 0.3, spiral: 0, burst: 0.1, sag: 0, glow: 0.7, ember: 0.25 },
  rise: { stagger: 0.6, mode: 'y', noise: 0.35, spiral: 0.05, burst: 0.12, sag: -0.35, glow: 0.8, ember: 0.3 },
  fall: { stagger: 0.6, mode: 'y', noise: 0.2, spiral: 0, burst: 0.05, sag: 0.7, glow: 0.5, ember: 0.15 },
  burst: { stagger: 0.25, mode: 'radial', noise: 0.5, spiral: 0.12, burst: 1.5, sag: 0, glow: 1.5, ember: 0.5 },
  burn: { stagger: 0.68, mode: 'aux', noise: 0.6, spiral: 0.04, burst: 0.2, sag: -0.55, glow: 2.2, ember: 1.0 },
  melt: { stagger: 0.5, mode: 'y', noise: 0.12, spiral: 0, burst: 0, sag: 0.45, glow: 0.3, ember: 0.1 },
};
const MODE = { random: 0, x: 1, y: 2, radial: 3, aux: 4 } as const;
export const travelOf = (t?: TravelName | Partial<Travel>): Travel =>
  typeof t === 'string' ? TRAVEL[t] : { ...TRAVEL.swarm, ...(t ?? {}) };

export type Pose = {
  x: number;
  y: number;
  z: number;
  scale: number;
  rx: number;
  ry: number;
  rz: number;
  /** The point the figure turns around, in its own units. Default: `pivot` of the manifest, else its centre. */
  pivot?: [number, number, number];
};
const POSE: Pose = { x: 0, y: 0, z: 0, scale: 1, rx: 0, ry: 0, rz: 0 };

export type SwarmLook = {
  /** Grain size, 1 = sized so a 2-unit figure closes into a surface. */
  size: number;
  exposure: number;
  /** Strength of the glow around solid grains. */
  halo: number;
  /** Brightness of glowing sand grains. */
  sand: number;
  /** 0..1: how much the moving light models the surface. */
  shade: number;
  breath: number;
  drift: number;
  /** 0..1: how much solid grains turn to glowing sand while they travel. */
  flightSand: number;
  pulseSpeed: number;
  twinkle: number;
  turbulence: number;
  accent: THREE.Color;
  light: THREE.Vector3;
  /** Pointer: radius in world units and push strength. */
  pointerRadius: number;
  pointerForce: number;
};

type Tween = { from: number; to: number; t: number; dur: number; ease: (x: number) => number; done?: () => void };
const easeInOut = (x: number) => x * x * (3 - 2 * x);
const SLOTS = ['A', 'B', 'C', 'D'] as const;
// A figure used while its file is still loading pops in grain by grain, in file order. A rim
// runs over the grains: behind it they are shown, inside it they grow.
const POP_SPEED = 1.05; // max rim speed, figures per second
const POP_RIM = 0.14; // max rim width, as a share of all grains
const POP_TIME = 0.26; // approx. grow time of one grain, seconds

export type MoveOpts = { duration?: number; travel?: TravelName | Partial<Travel>; ease?: (x: number) => number };

export class Swarm {
  readonly object = new THREE.Group();
  readonly store: FigureStore;
  readonly count: number;
  readonly look: SwarmLook;
  /** Where the whole swarm sits. Tween these freely. */
  readonly anchor = new THREE.Vector3();
  anchorScale = 1;
  /** 0..1: presence of the swarm (particles appear one by one). */
  reveal = 1;
  /**
   * A transform over everything (default identity). Copy a camera's world matrix into it and the
   * swarm rides with that camera: anchor and poses are then in the camera's own space.
   */
  readonly frame = new THREE.Matrix4();
  /** The point the swarm is drawn into when `sink` rises from 0 to 1 (world space). */
  readonly sinkPoint = new THREE.Vector3();
  readonly sinkAxis = new THREE.Vector3(0, 0, 1);
  sink = 0;
  /** -1..1 on both axes: where the figures look (set by the stage from the pointer). */
  readonly attention = new THREE.Vector2();
  attentionAmount = 1;

  private geometry = new THREE.BufferGeometry();
  private solid: THREE.Points;
  private glow: THREE.Points;
  private uniforms: Record<string, THREE.IUniform>;
  private slots: Figure[] = [];
  // Figures bound while still loading: rim position (0 … 1 + POP_RIM) and speed.
  // Removed once all grains are in.
  private arriving = new Map<Figure, { at: number; speed: number }>();
  private poses = new Map<string, Pose>();
  private spins = new Map<string, number>();
  private att = new THREE.Vector2();

  // journey
  private mix = 0;
  private mixTween: Tween | null = null;
  private journeyQueue: { name: string; opts: MoveOpts } | null = null;
  private place = 0;
  private placeTarget = 0;
  private sequence: string[] | null = null;
  private seqTravel: (TravelName | Partial<Travel>)[] | TravelName | Partial<Travel> | undefined;
  private seqIndex = -1;
  // override
  private over = 1;
  private overTween: Tween | null = null;
  private overW = 0;
  private overWTween: Tween | null = null;
  private overQueue: { name: string | null; opts: MoveOpts } | null | undefined;
  private overActive: string | null = null;
  private overWant: string | null = null;

  private trail: { p: THREE.Vector3; w: number }[] = [];
  private lastTrail = new THREE.Vector3(1e9, 0, 0);
  private shocks: { p: THREE.Vector3; age: number; s: number }[] = [];
  private time = 0;

  constructor(store: FigureStore, opts: { seed?: number; initial?: string; renderOrder?: number } = {}) {
    this.store = store;
    this.count = store.count;
    const n = this.count;
    const rnd = mulberry(opts.seed ?? 1);
    const rand = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) rand[i] = rnd();
    this.geometry.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
    // three needs a `position` attribute to know the draw count. Its x carries the grain's index
    // in the figure file, 0..1 (arrival order). It lives here because the shader already uses
    // all 16 vertex attributes (three declares position, normal and uv itself).
    const ord = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) ord[i * 3] = (i + 0.5) / n;
    this.geometry.setAttribute('position', new THREE.BufferAttribute(ord, 3));
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.look = {
      size: 1,
      exposure: 1,
      halo: 0.07,
      sand: 0.5,
      shade: 0.65,
      breath: 1,
      drift: 1,
      flightSand: 0.85,
      pulseSpeed: 0.22,
      twinkle: 0.45,
      turbulence: 0.9,
      accent: new THREE.Color(1.0, 0.62, 0.28),
      light: new THREE.Vector3(-0.45, 0.6, 0.66).normalize(),
      pointerRadius: 0.34,
      pointerForce: 0.16,
    };

    const m4 = () => [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
    const v3 = (k: number) => Array.from({ length: k }, () => new THREE.Vector3());
    const v4 = (k: number) => Array.from({ length: k }, () => new THREE.Vector4());
    this.uniforms = {
      uMin: { value: v3(4) },
      uExt: { value: v3(4) },
      uModel: { value: m4() },
      uCenter: { value: v3(4) },
      uLook: { value: v4(4) },
      uGain: { value: [1, 1, 1, 1] },
      uOrbit: { value: Array.from({ length: 4 }, () => new THREE.Vector2(0, 1e6)) },
      uMix: { value: 0 },
      uOver: { value: 1 },
      uOverW: { value: 0 },
      uTravA: { value: v4(3) },
      uTravB: { value: v4(3) },
      uTime: { value: 0 },
      uPass: { value: 0 },
      uSize: { value: 0.01 },
      uPx: { value: 1000 },
      uBreath: { value: 1 },
      uDrift: { value: 1 },
      uTurbFreq: { value: 0.9 },
      uShade: { value: 0.65 },
      uExposure: { value: 1 },
      uHalo: { value: 0.1 },
      uSand: { value: 0.5 },
      uFlightSand: { value: 0.85 },
      uPulseSpeed: { value: 0.22 },
      uTwinkle: { value: 0.45 },
      uAccent: { value: this.look.accent },
      uLightDir: { value: new THREE.Vector3(0, 0, 1) },
      uRayO: { value: new THREE.Vector3(0, 0, 100) },
      uRayD: { value: new THREE.Vector3(0, 0, -1) },
      uRayR: { value: 0.34 },
      uRayF: { value: 0 },
      uTrail: { value: v4(6) },
      uShock: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, -1)) },
      uShockS: { value: [0, 0, 0, 0] },
      uReveal: { value: 1 },
      uFlash: { value: new THREE.Vector4(-1, 0, 0, 0) },
      uSink: { value: new THREE.Vector4(0, 0, 0, 0) },
      uSinkAxis: { value: this.sinkAxis },
      // x > 1 means every grain is shown (complete figure).
      uHave: { value: Array.from({ length: 4 }, () => new THREE.Vector2(2, 1)) },
    };
    const mat = (pass: number) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { ...this.uniforms, uPass: { value: pass } },
        depthTest: true,
        depthWrite: pass === 0,
        transparent: pass === 1,
        blending: pass === 0 ? THREE.NoBlending : THREE.AdditiveBlending,
      });
      return m;
    };
    this.solid = new THREE.Points(this.geometry, mat(0));
    this.glow = new THREE.Points(this.geometry, mat(1));
    this.solid.frustumCulled = this.glow.frustumCulled = false;
    this.solid.renderOrder = opts.renderOrder ?? 1;
    this.glow.renderOrder = (opts.renderOrder ?? 1) + 1;
    this.object.add(this.solid, this.glow);

    const first = store.get(opts.initial ?? 'sky') ?? store.get('sky')!;
    for (let i = 0; i < 4; i++) this.setSlot(i, first);
    this.setTravel(0, TRAVEL.swarm);
    this.setTravel(1, TRAVEL.swarm);
    this.setTravel(2, TRAVEL.swarm);
  }

  // ---- figures and poses -------------------------------------------------------------------

  /** The pose of one figure; it stays with the figure through every morph. */
  pose(name: string): Pose {
    let p = this.poses.get(name);
    if (!p) this.poses.set(name, (p = { ...POSE }));
    return p;
  }
  setPose(name: string, p: Partial<Pose>) {
    Object.assign(this.pose(name), p);
    return this;
  }

  private setSlot(i: number, f: Figure) {
    this.slots[i] = f;
    // Only figures used before they are complete pop in.
    if (!f.done && !this.arriving.has(f)) this.arriving.set(f, { at: 0, speed: 0 });
    const s = SLOTS[i];
    this.geometry.setAttribute('pos' + s, f.pos);
    this.geometry.setAttribute('nrm' + s, f.nrm);
    this.geometry.setAttribute('col' + s, f.col);
    (this.uniforms.uMin.value as THREE.Vector3[])[i].copy(f.bboxMin);
    (this.uniforms.uExt.value as THREE.Vector3[])[i].copy(f.bboxSize);
  }
  private setTravel(i: number, t: Travel) {
    (this.uniforms.uTravA.value as THREE.Vector4[])[i].set(t.stagger, t.noise, t.spiral, t.burst);
    (this.uniforms.uTravB.value as THREE.Vector4[])[i].set(MODE[t.mode], t.sag, t.glow, t.ember);
  }
  private fig(name: string): Figure | undefined {
    const f = this.store.get(name);
    if (!f) void this.store.load(name).catch(() => {});
    return f;
  }

  /** Name of the figure the journey currently rests on or travels to. */
  get current(): string {
    return (this.mix >= 0.5 ? this.slots[1] : this.slots[0]).name;
  }
  /** 0..1: how much of the swarm is in flight right now. */
  get energy(): number {
    const a = Math.sin(Math.PI * this.mix);
    const b = this.overW > 0 ? Math.sin(Math.PI * this.over) * this.overW : 0;
    const c = Math.sin(Math.PI * this.overW);
    return Math.min(1, a + b + c);
  }

  // ---- journey -----------------------------------------------------------------------------

  /** Show a figure at once, without a move. */
  show(name: string) {
    const f = this.fig(name);
    if (!f) return this;
    this.sequence = null;
    this.mixTween = null;
    this.journeyQueue = null;
    this.setSlot(0, f);
    this.setSlot(1, f);
    this.mix = 0;
    return this;
  }

  /** Turn into a figure over time. Safe to call at any moment. */
  morphTo(name: string, opts: MoveOpts = {}) {
    this.sequence = null;
    if (this.mixTween) {
      if (this.slots[1].name === name) return this;
      // Finish the running move quickly, then go on.
      this.journeyQueue = { name, opts };
      this.mixTween.dur = Math.min(this.mixTween.dur, this.mixTween.t + 0.22);
      return this;
    }
    if (this.current === name) return this;
    const f = this.fig(name);
    if (!f) {
      // Start once the figure can be shown; the rest streams in during the move.
      void this.store.open(name).then(() => this.morphTo(name, opts)).catch(() => {});
      return this;
    }
    if (this.mix >= 0.5) this.setSlot(0, this.slots[1]);
    this.setSlot(1, f);
    this.mix = 0;
    this.setTravel(0, travelOf(opts.travel));
    this.mixTween = {
      from: 0,
      to: 1,
      t: 0,
      dur: opts.duration ?? 2.2,
      ease: opts.ease ?? easeInOut,
      done: () => {
        const q = this.journeyQueue;
        this.journeyQueue = null;
        if (q) this.morphTo(q.name, q.opts);
      },
    };
    return this;
  }

  /**
   * Drive the journey from a position along a list of figures (scroll): place 2.4 is 40% of the
   * way from figure 2 to figure 3. The swarm follows smoothly and passes through every figure
   * on the way, also when the position jumps.
   */
  setJourney(sequence: string[], place: number, travel?: (TravelName | Partial<Travel>)[] | TravelName | Partial<Travel>) {
    if (this.sequence !== sequence) {
      this.sequence = sequence;
      this.seqIndex = -1;
      this.mixTween = null;
      this.journeyQueue = null;
      this.place = place;
    }
    this.seqTravel = travel;
    this.placeTarget = Math.max(0, Math.min(sequence.length - 1, place));
    return this;
  }
  /** Jump the journey to a place without flying there (first frame, a route change). */
  snapJourney() {
    this.place = this.placeTarget;
    return this;
  }

  private stepJourney(dt: number) {
    const seq = this.sequence;
    if (!seq) return;
    // Follow the target with a speed limit, so a jump of several figures still passes through each.
    const d = this.placeTarget - this.place;
    const step = d * Math.min(1, dt * 7);
    const max = dt * 3.2;
    this.place += Math.abs(step) > max ? Math.sign(d) * max : step;
    if (Math.abs(this.placeTarget - this.place) < 0.0005) this.place = this.placeTarget;
    let k = Math.min(seq.length - 2, Math.floor(this.place));
    if (k < 0) k = 0;
    const a = this.store.get(seq[k]);
    const b = this.store.get(seq[Math.min(seq.length - 1, k + 1)]);
    if (!a || !b) {
      if (!a) this.fig(seq[k]);
      if (!b) this.fig(seq[Math.min(seq.length - 1, k + 1)]);
    }
    const fa = a ?? this.slots[0];
    const fb = b ?? a ?? this.slots[1];
    if (this.slots[0] !== fa) this.setSlot(0, fa);
    if (this.slots[1] !== fb) this.setSlot(1, fb);
    if (k !== this.seqIndex) {
      this.seqIndex = k;
      const t = Array.isArray(this.seqTravel) ? this.seqTravel[k] : this.seqTravel;
      this.setTravel(0, travelOf(t));
    }
    this.mix = Math.max(0, Math.min(1, this.place - k));
  }

  // ---- override ----------------------------------------------------------------------------

  /** Lay another figure over the journey (hover, a click, a state). null lets go of it. */
  override(name: string | null, opts: MoveOpts = {}) {
    this.overWant = name;
    if (name === this.overActive && this.overQueue === undefined) return this;
    if (this.overTween || this.overWTween) {
      this.overQueue = { name, opts };
      for (const tw of [this.overTween, this.overWTween]) if (tw) tw.dur = Math.min(tw.dur, tw.t + 0.2);
      return this;
    }
    this.overQueue = undefined;
    const next = () => {
      const q = this.overQueue;
      this.overQueue = undefined;
      if (q) this.override(q.name, q.opts);
    };
    if (name === null) {
      if (this.overW <= 0) {
        this.overActive = null;
        return this;
      }
      this.overActive = null;
      this.setTravel(2, travelOf(opts.travel));
      this.overWTween = { from: this.overW, to: 0, t: 0, dur: opts.duration ?? 1.2, ease: opts.ease ?? easeInOut, done: next };
      return this;
    }
    const f = this.fig(name);
    if (!f) {
      void this.store.open(name).then(() => this.overWant === name && this.override(name, opts)).catch(() => {});
      return this;
    }
    this.overActive = name;
    if (this.overW <= 0.001) {
      this.setSlot(2, f);
      this.setSlot(3, f);
      this.over = 1;
      this.setTravel(2, travelOf(opts.travel));
      this.overWTween = { from: 0, to: 1, t: 0, dur: opts.duration ?? 1.3, ease: opts.ease ?? easeInOut, done: next };
    } else {
      this.setSlot(2, this.slots[3]);
      this.setSlot(3, f);
      this.over = 0;
      this.setTravel(1, travelOf(opts.travel));
      this.overTween = { from: 0, to: 1, t: 0, dur: opts.duration ?? 1.3, ease: opts.ease ?? easeInOut, done: next };
    }
    return this;
  }
  get overridden(): string | null {
    return this.overActive;
  }

  // ---- interaction -------------------------------------------------------------------------

  /** The pointer as a ray in world space. strength 0 switches it off. */
  setPointer(origin: THREE.Vector3, dir: THREE.Vector3, hit: THREE.Vector3 | null, strength = 1) {
    (this.uniforms.uRayO.value as THREE.Vector3).copy(origin);
    (this.uniforms.uRayD.value as THREE.Vector3).copy(dir);
    this.pointerStrength = strength;
    if (hit && strength > 0 && hit.distanceToSquared(this.lastTrail) > 0.012) {
      this.lastTrail.copy(hit);
      this.trail.unshift({ p: hit.clone(), w: 1 });
      if (this.trail.length > 6) this.trail.pop();
    }
  }
  private pointerStrength = 0;
  private pointerNow = 0;

  /** A ring that runs through the swarm from a point (a click). */
  pulse(at: THREE.Vector3, strength = 1) {
    this.shocks.unshift({ p: at.clone(), age: 0, s: strength });
    if (this.shocks.length > 4) this.shocks.pop();
  }

  /** Send one light pulse through the figure along its `aux` channel. */
  flash(duration = 1.1, strength = 1) {
    this.flashT = 0;
    this.flashDur = duration;
    this.flashS = strength;
  }
  private flashT = -1;
  private flashDur = 1;
  private flashS = 1;

  /**
   * Where a point of a figure is in the world right now (its pose, spin and orbit applied).
   * `local` is in the figure's own units, e.g. an anchor from the manifest.
   */
  worldOf(name: string, local: ArrayLike<number>, out = new THREE.Vector3()): THREE.Vector3 {
    const i = Math.max(0, this.slots.findIndex((f) => f.name === name));
    const f = this.slots[i];
    out.set(local[0], local[1], local[2]);
    const orbit = f.meta.look?.orbit ?? 0;
    const lk = f.meta.look ?? {};
    if (orbit && Math.hypot(out.x, out.z) >= (lk.orbitMinR ?? 0) && Math.abs(out.y) <= (lk.orbitMaxY ?? 1e6)) {
      const r = Math.hypot(out.x, out.z);
      const a = (this.time * 0.22 * orbit) / (0.12 + Math.pow(r, 1.5));
      const c = Math.cos(a);
      const s = Math.sin(a);
      out.set(out.x * c - out.z * s, out.y, out.x * s + out.z * c);
    }
    return out.applyMatrix4((this.uniforms.uModel.value as THREE.Matrix4[])[i]);
  }

  // ---- frame -------------------------------------------------------------------------------

  private tick(tw: Tween | null, dt: number): [number, Tween | null] {
    if (!tw) return [NaN, null];
    tw.t += dt;
    const x = tw.dur <= 0 ? 1 : Math.min(1, tw.t / tw.dur);
    const v = tw.from + (tw.to - tw.from) * tw.ease(x);
    return [v, x >= 1 ? null : tw];
  }

  private model(i: number, m: THREE.Matrix4, dt: number) {
    const f = this.slots[i];
    const p = this.poses.get(f.name) ?? POSE;
    const lk = f.meta.look ?? {};
    let spin = this.spins.get(f.name) ?? 0;
    if (lk.spin && i === this.spinOwner(f)) {
      spin += lk.spin * dt;
      this.spins.set(f.name, spin);
    }
    const maxYaw = lk.maxYaw ?? 0.5;
    const maxPitch = lk.maxPitch ?? 0.28;
    const yaw = this.att.x * maxYaw * this.attentionAmount;
    const pitch = -this.att.y * maxPitch * this.attentionAmount;
    _e.set(p.rx + pitch, p.ry + spin + yaw, p.rz, 'YXZ');
    _q.setFromEuler(_e);
    const sc = p.scale * this.anchorScale;
    _s.setScalar(sc);
    _p.set(p.x, p.y, p.z).multiplyScalar(this.anchorScale).add(this.anchor);
    const pv = p.pivot ?? f.meta.pivot;
    if (pv) {
      // Turn around the pivot instead of the centre: T(pivot) R T(-pivot).
      _v.set(pv[0], pv[1], pv[2]).multiplyScalar(sc);
      _p.add(_v).sub(_v.applyQuaternion(_q));
    }
    m.compose(_p, _q, _s).premultiply(this.frame);
    (this.uniforms.uCenter.value as THREE.Vector3[])[i].setFromMatrixPosition(m);
    (this.uniforms.uGain.value as number[])[i] = lk.gain ?? 1;
    (this.uniforms.uOrbit.value as THREE.Vector2[])[i].set(lk.orbitMinR ?? 0, lk.orbitMaxY ?? 1e6);
    (this.uniforms.uLook.value as THREE.Vector4[])[i].set((lk.pointSize ?? 1) * (lk.style === 'sand' ? Math.min(1.6, Math.sqrt(sc)) : sc), lk.style === 'sand' ? 0 : 1, lk.orbit ?? 0, lk.pulse ?? 0);
  }
  // A figure can sit in two slots at once; only the first advances its spin.
  private spinOwner(f: Figure) {
    return this.slots.indexOf(f);
  }

  /** Call once per frame. `px` = drawing-buffer height / (2 * tan(fov / 2)). */
  update(time: number, dt: number, px: number) {
    this.time = time;
    dt = Math.min(dt, 0.1);
    this.stepJourney(dt);

    if (this.mixTween) {
      const tw = this.mixTween;
      const [v, rest] = this.tick(tw, dt);
      this.mix = v;
      this.mixTween = rest;
      if (!rest) tw.done?.();
    }
    if (this.overTween) {
      const tw = this.overTween;
      const [v, rest] = this.tick(tw, dt);
      this.over = v;
      this.overTween = rest;
      if (!rest) tw.done?.();
    }
    if (this.overWTween) {
      const tw = this.overWTween;
      const [v, rest] = this.tick(tw, dt);
      this.overW = v;
      this.overWTween = rest;
      if (!rest) tw.done?.();
    }

    // The rim follows the loaded share, capped at POP_SPEED (so a figure that arrived at once
    // still pops in), and overshoots the end so the last grains reach full size.
    for (const [f, a] of this.arriving) {
      // Load failed: the store dropped the figure, so drop it here too.
      if (!f.done && this.store.get(f.name) !== f && !this.slots.includes(f)) {
        this.arriving.delete(f);
        continue;
      }
      const gap = (f.done ? 1 + POP_RIM : f.have) - a.at;
      const step = dt > 0 ? Math.max(0, Math.min(gap, dt * POP_SPEED, Math.max(gap * (1 - Math.exp(-dt * 6)), dt * 0.05))) : 0;
      a.at += step;
      if (dt > 0) a.speed += (step / dt - a.speed) * (1 - Math.exp(-dt * 5));
      if (f.done && a.at >= 1 + POP_RIM - 1e-5) this.arriving.delete(f);
    }
    const have = this.uniforms.uHave.value as THREE.Vector2[];
    for (let i = 0; i < 4; i++) {
      const a = this.arriving.get(this.slots[i]);
      // Rim width = grains that arrive within POP_TIME, i.e. how long one grain takes to grow.
      if (a) have[i].set(a.at, 1 / Math.max(0.004, Math.min(POP_RIM, a.speed * POP_TIME)));
      else have[i].set(2, 1);
    }

    const k = 1 - Math.exp(-dt * 4);
    this.att.lerp(this.attention, k);
    const models = this.uniforms.uModel.value as THREE.Matrix4[];
    for (let i = 0; i < 4; i++) this.model(i, models[i], dt);

    const u = this.uniforms;
    const L = this.look;
    u.uMix.value = this.mix;
    u.uOver.value = this.over;
    u.uOverW.value = this.overW;
    u.uTime.value = time;
    u.uPx.value = px;
    // ~ the spacing of n points spread over a 2-unit figure, scaled up slightly so it closes.
    u.uSize.value = (3.0 / Math.sqrt(this.count)) * L.size;
    u.uBreath.value = L.breath;
    u.uDrift.value = L.drift;
    u.uTurbFreq.value = L.turbulence;
    u.uShade.value = L.shade;
    u.uExposure.value = L.exposure;
    u.uHalo.value = L.halo;
    u.uSand.value = L.sand;
    u.uFlightSand.value = L.flightSand;
    u.uPulseSpeed.value = L.pulseSpeed;
    u.uTwinkle.value = L.twinkle;
    u.uReveal.value = this.reveal;
    u.uRayR.value = L.pointerRadius;
    this.pointerNow += (this.pointerStrength - this.pointerNow) * k;
    u.uRayF.value = L.pointerForce * this.pointerNow;

    const trail = u.uTrail.value as THREE.Vector4[];
    for (let i = 0; i < 6; i++) {
      const t = this.trail[i];
      if (t) {
        t.w *= Math.exp(-dt * 2.2);
        trail[i].set(t.p.x, t.p.y, t.p.z, i === 0 ? 0 : t.w * this.pointerNow);
      } else trail[i].set(0, 0, 0, 0);
    }
    const shock = u.uShock.value as THREE.Vector4[];
    const shockS = u.uShockS.value as number[];
    for (let i = 0; i < 4; i++) {
      const s = this.shocks[i];
      if (s) {
        s.age += dt;
        shock[i].set(s.p.x, s.p.y, s.p.z, s.age > 3 ? -1 : s.age);
        shockS[i] = s.s;
      } else shock[i].set(0, 0, 0, -1);
    }
    if (this.flashT >= 0) {
      this.flashT += dt;
      const x = this.flashT / this.flashDur;
      (u.uFlash.value as THREE.Vector4).set(x * 1.3 - 0.1, this.flashS * Math.sin(Math.PI * Math.min(1, x)) ** 0.5, 0, 0);
      if (x >= 1) {
        this.flashT = -1;
        (u.uFlash.value as THREE.Vector4).set(-1, 0, 0, 0);
      }
    }
    (u.uSink.value as THREE.Vector4).set(this.sinkPoint.x, this.sinkPoint.y, this.sinkPoint.z, this.sink);
    // The light direction is relative to `frame`.
    (u.uLightDir.value as THREE.Vector3).copy(_l.copy(L.light).transformDirection(_m.copy(this.frame)));
    this.object.visible = this.reveal > 0.001;
  }

  dispose() {
    this.geometry.dispose();
    (this.solid.material as THREE.Material).dispose();
    (this.glow.material as THREE.Material).dispose();
    this.object.removeFromParent();
  }
}

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _l = new THREE.Vector3();
