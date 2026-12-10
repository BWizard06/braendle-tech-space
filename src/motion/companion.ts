// Drives the particle swarm from page state. The core value is `place`, a continuous position
// along the home page's chapters (0 = intro … 6 = contact), derived from scroll; it determines
// which figure the swarm forms and where. Selections, hover figures and other pages are applied
// as overrides on top of that base sequence, so transitions never jump.
import { gsap } from 'gsap';
import { glSupported, onPage, prefersReducedMotion } from '../engine';
import { chapters } from '../data/story';
import { audio } from './audio';
import type { FigureStore, Stage, Swarm, TravelName } from '../swarm';
import { createPull, type Pull } from './pull';

type Slot = {
  el: HTMLElement;
  figures: string[];
  top: number; left: number; w: number; h: number;
  secTop: number; secH: number;
  /** 1 = figure scrolls with its slot; less = parallax (follows the scroll only partly). */
  follow: number;
};
type Chapter = { el: HTMLElement; top: number; h: number };

const SEQ = ['sky', ...chapters.map((c) => c.figure)];
const TRAVELS = chapters.map((c) => c.travel) as TravelName[];
const HOLD = 0.2; // plateau around each chapter's rest position, in viewport heights per side
const ATTENTION = 0.32; // share of the figure's pointer-facing rotation that is applied

/** Per-figure transition style and fit adjustments within its slot (fill, offsets, rotation). */
const TUNE: Record<string, { travel?: TravelName; fill?: number; dx?: number; dy?: number; ry?: number; rx?: number; rz?: number }> = {
  face: { fill: 0.95, rx: -0.08 },
  brain: { fill: 0.8, dx: 0.05, ry: 0.9, travel: 'swarm' },
  katana: { travel: 'wipe', fill: 1.0 },
  watch: { travel: 'spiral', fill: 0.9 },
  villa: { travel: 'rise', fill: 0.86 },
  dumbbell: { travel: 'fall', fill: 0.84 },
  desk: { travel: 'burst', fill: 0.72, dx: -0.02 },
  chart: { travel: 'rise', fill: 0.86 },
  net: { travel: 'burst', fill: 0.8, dx: 0.04 },
  window: { travel: 'wipe', fill: 0.95 },
  stack: { travel: 'rise', fill: 0.68 },
  rack: { travel: 'fall', fill: 0.9 },
  eye: { travel: 'spiral', fill: 0.95 },
  galaxy: { fill: 1.1, rx: 1.02, rz: 0.3 },
  blackhole: { fill: 0.92, rx: 0.21, rz: -0.12 },
  cloud: { fill: 0.7 },
};
const travelOf = (name: string | null): TravelName => (name && TUNE[name]?.travel) || 'swarm';

const html = () => document.documentElement;
const c01 = (x: number) => Math.min(1, Math.max(0, x));
const desktop = () => innerWidth >= 900;

let stage: Stage | null = null;
let swarm: Swarm | null = null;
// Secondary particle system for light pulses running over the brain (see buildThoughts).
let spark: Swarm | null = null;
let sparkStore: FigureStore | null = null;
let sparkReady = false;
let THREE_: typeof import('three') | null = null;
let live = false; // stage is rendering
let failed = false;
// Loading intro: stars fade in while the first figure's data loads (stepStars). `name` is that
// figure, '' if the page has none.
const stars = { on: false, t: 0, v: 0, name: '', lost: false };
// Figures that failed to load; their static fallbacks stay visible (slotsLive).
const lost = new Set<string>();

let mode: 'home' | 'page' = 'home';
let pageFigure: string | null = null;
let chaptersM: Chapter[] = [];
let slots: Slot[] = [];
let marks: { el: HTMLElement; id: number; local: [number, number, number]; x: number; y: number }[] = [];
// SVG path drawn over the galaxy figure through its stations.
const trail = {
  root: null as HTMLElement | null, path: null as SVGPathElement | null, lead: null as SVGPathElement | null,
  /** Stations lit, and how much of the path is drawn (eases towards `lit`). */
  lit: 0, drawn: 0,
  /** Hovered station; a leader line connects it to its row. */
  hot: -1, row: null as HTMLElement | null,
};
let hole: import('./hole').Hole | null = null;
let shooter: ReturnType<typeof import('./shooter').createShooter> | null = null;
let holeOn = 0;
const lean = { x: 0, y: 0 };
// End-of-page black-hole pull: progress 0..1, max scroll position, and the text pull (pull.ts).
let suck = 0, maxY = 0;
let pull: Pull | null = null;
// Intro: the swarm first forms the heading text, then the face (which can nod).
const naming = { on: false, light: 0 };
let nameBox: { left: number; top: number; w: number; h: number; y0: number } | null = null;
const nod = { a: 0 };
let view = { width: 6, height: 3.78 };
let W = 1, H = 1;

const intro = { p: 0 };
let place = 0;
let current = -1;
const here: boolean[] = [];
const sel: (string | null)[] = chapters.map(() => null);
let hoverFig: string | null = null;
let wanted: string | null | undefined;
let lastOverrideAt = -10;
const carry = new Map<string, { x: number; y: number; scale: number; t: number }>();

let lastScroll = 0;
let shown = 0; // displayed place: the scroll place, or snapped to the nearest chapter once scrolling rests

let heatWant = 0, heat = 0;

// Drag rotation (springs back on release) and scroll-velocity lean.
const turn = { x: 0, y: 0, vx: 0, vy: 0, held: false };
let push = 0, lastY = 0, pace = 0;
let turnMax = 1, rawY = 0, rawX = 0; // rotation limit of the held figure, and raw drag accumulated
const gulp = { v: 0 };
let slow = 0, dprCap = 2;
let lastEnergy = 0, energyTick = 0;

const chapterFns = new Set<(i: number) => void>();
const hereFns = new Set<(i: number, on: boolean) => void>();

// ---- layout measurement -----------------------------------------------------------------------

function measure() {
  W = innerWidth; H = innerHeight;
  const y = scrollY;
  chaptersM = [...document.querySelectorAll<HTMLElement>('.ch[data-ch]')].map((el) => {
    const r = el.getBoundingClientRect();
    return { el, top: r.top + y, h: r.height };
  });
  slots = [...document.querySelectorAll<HTMLElement>('[data-slot]')].map((el) => {
    const r = el.getBoundingClientRect();
    const sec = el.closest<HTMLElement>('.ch, [data-stage]') ?? el;
    const s = sec.getBoundingClientRect();
    return {
      el, figures: (el.dataset.figures ?? '').split(' ').filter(Boolean),
      top: r.top + y, left: r.left, w: r.width, h: r.height,
      secTop: s.top + y, secH: s.height,
      // data-follow="1" opts out of parallax (e.g. text wraps around the figure).
      follow: mode === 'page' || !desktop() || s.height > H * 1.08 || el.dataset.follow === '1' ? 1 : 0.35,
    };
  });
  if (stage) view = stage.view();
  maxY = document.documentElement.scrollHeight - H;
  pull?.clear(); // letter positions are re-measured on next use
}

const ease = (x: number) => { const t = c01(x); return t * t * (3 - 2 * t); };

/** End-of-page black-hole pull. Everything is a function of scroll position, so scrolling back
 *  reverses it. */
function drawIn(y: number, dt: number) {
  if (!stage || !swarm) return;
  let far = 0, y0 = 0;
  if (mode === 'home' && chaptersM.length > 6) {
    // Starts at the chapter's rest position, or at the last screen if the chapter is taller.
    y0 = Math.max(restOf(6), maxY - H * 0.85);
    if (maxY - y0 > 80) far = c01((y - y0) / (maxY - y0));
  }
  suck += (far - suck) * (1 - Math.exp(-dt * 9));
  if (far === 0 && suck < 0.001) suck = 0;

  // Stars are pulled in last (second half of the progress).
  const sky = stage.sky;
  if (sky) {
    sky.sink = ease((suck - 0.4) / 0.6);
    if (sky.sink > 0) { const p = swarm.pose('blackhole'); sky.sinkPoint.set(p.x, p.y, p.z); }
  }

  if (pull && (!pull.root.isConnected || mode !== 'home')) { pull.clear(); pull = null; }
  if (!pull && mode === 'home') {
    const el = document.querySelector<HTMLElement>('.kontakt .ch__text');
    if (el) pull = createPull(el);
  }
  if (!pull) return;
  const p = swarm.pose('blackhole');
  const centre = stage.toScreen(_v.set(p.x, p.y, p.z), _s);
  pull.set(suck, centre.x, centre.y, y0);
}

/** Place along the page for a scroll position: chapters rest on a plateau, travel in between. */
function placeAt(y: number) {
  const n = chaptersM.length;
  if (!n) return 0;
  const hold = H * HOLD;
  const a = (i: number) => chaptersM[i]!.top - hold;
  const b = (i: number) => Math.max(chaptersM[i]!.top, chaptersM[i]!.top + chaptersM[i]!.h - H) + hold;
  if (y <= b(0)) return 0;
  for (let i = 1; i < n; i++) {
    if (y < a(i)) return i - 1 + (y - b(i - 1)) / Math.max(1, a(i) - b(i - 1));
    if (y <= b(i)) return i;
  }
  return n - 1;
}
/** Scroll position at which chapter i rests. */
export function restOf(i: number) {
  const c = chaptersM[i];
  return c ? c.top : 0;
}

// ---- poses: fit figures into their layout slots ------------------------------------------------

function slotTop(s: Slot, y: number) {
  const rest = Math.min(Math.max(y, s.secTop), Math.max(s.secTop, s.secTop + s.secH - H));
  return s.top - rest + (rest - y) * s.follow;
}

/** Fit box of a figure. Flat discs (galaxy, black hole) have almost no bbox height, so their
 *  height is approximated from their width as seen at their pose tilt. */
function boxOf(name: string, f: { bboxSize: { x: number; y: number } }): [number, number] {
  const bx = f.bboxSize.x;
  return [bx, name === 'galaxy' ? bx * 0.95 : name === 'blackhole' ? bx * 0.6 : f.bboxSize.y];
}
const BRAIN_SWAY = 0.16;
const nearest = new Map<string, number>();
let clock = 0;
let pageWant: string | null = null;
function layoutPoses(y: number, dt: number) {
  if (!swarm || !stage) return;
  nearest.clear();
  for (const s of slots) {
    const top = slotTop(s, y);
    const away = Math.abs(top + s.h / 2 - H / 2);
    const ww = (s.w / W) * view.width, wh = (s.h / H) * view.height;
    const cx = ((s.left + s.w / 2) / W - 0.5) * view.width;
    const cy = (0.5 - (top + s.h / 2) / H) * view.height;
    for (const name of s.figures) {
      // A figure may appear in several slots; the one nearest the viewport centre wins.
      if ((nearest.get(name) ?? Infinity) < away) continue;
      nearest.set(name, away);
      const f = stage.store.get(name);
      const t: (typeof TUNE)[string] = TUNE[name] ?? {};
      const [bx, by] = f ? boxOf(name, f) : [1.5, 2];
      const scale = Math.min(ww / bx, wh / by) * (t.fill ?? 1);
      let x = cx + (t.dx ?? 0) * ww, yy = cy + (t.dy ?? 0) * wh, sc = scale;
      // After a page change, ease from the previous position (quartic ease-out over 1.15 s).
      const c = carry.get(name);
      if (c) {
        c.t = Math.min(1, c.t + dt / 1.15);
        const e = 1 - Math.pow(1 - c.t, 4);
        x = c.x + (x - c.x) * e; yy = c.y + (yy - c.y) * e; sc = c.scale + (sc - c.scale) * e;
        if (c.t >= 1) carry.delete(name);
      }
      const p = swarm.pose(name);
      p.x = x; p.y = yy; p.scale = sc;
      // The brain only sways slightly so its back never faces the viewer.
      p.rx = t.rx ?? 0; p.ry = (t.ry ?? 0) + (name === 'brain' ? Math.sin(clock * 0.3) * BRAIN_SWAY : 0); p.rz = t.rz ?? 0;
      // Idle drift with a per-name phase. Skipped for project images (a screenshot overlays them).
      if (!name.startsWith('shot-')) {
        const ph = name.length * 1.7 + name.charCodeAt(0);
        p.y += Math.sin(clock * 0.46 + ph) * 0.0085 * view.height;
        p.x += Math.sin(clock * 0.31 + ph * 0.6) * 0.003 * view.width;
        if (name !== 'blackhole' && name !== 'galaxy') p.rz += Math.sin(clock * 0.37 + ph * 1.3) * 0.014;
      }
      // Compensate for perspective: off-centre, the face would otherwise appear turned away and
      // turn asymmetrically.
      if (name === 'face') { p.rx += nod.a + Math.atan2(yy, 6) * 0.9; p.ry -= Math.atan2(x, 6) * 0.9; }
      // Pointer lean (hole.ts is rendered with the same tilt).
      if (name === 'blackhole') { p.rx += lean.y; p.rz += lean.x; }
      // Drag rotation and scroll lean. The black hole only tilts; project images stay flat.
      if (!name.startsWith('shot-')) {
        if (name === 'blackhole') { p.rx += turn.x * 0.35; p.rz += turn.y * 0.25; }
        else { p.ry += turn.y; p.rx += turn.x + push; }
      }
    }
  }
  // The text figure is placed exactly over the heading it was rasterised from.
  if (nameBox) {
    const p = swarm.pose('name');
    const top = nameBox.top + nameBox.y0 - y;
    p.x = ((nameBox.left + nameBox.w / 2) / W - 0.5) * view.width;
    p.y = (0.5 - (top + nameBox.h / 2) / H) * view.height;
    p.z = 0; p.scale = 1; p.rx = p.ry = p.rz = 0;
  }
}

// ---- intro: the swarm forms the heading text ---------------------------------------------------

/** Rasterises the rendered heading to a canvas and samples it into a particle figure. */
function buildName(): boolean {
  const h1 = document.querySelector<HTMLElement>('[data-name]');
  if (!h1 || !stage || !THREE_) return false;
  const r = h1.getBoundingClientRect();
  if (r.width < 80 || r.height < 30) return false;
  const pad = 6;
  const k = Math.min(2, 1500 / r.width); // canvas pixels per CSS pixel
  const cw = Math.ceil((r.width + pad * 2) * k), ch = Math.ceil((r.height + pad * 2) * k);
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  const cs = getComputedStyle(h1);
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * k}px ${cs.fontFamily}`;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  const asc = ctx.measureText('B').fontBoundingBoxAscent;
  // Draw each glyph at its measured DOM position so tracking and line breaks match the page.
  const range = document.createRange();
  const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    for (let i = 0; i < text.length; i++) {
      if (!text[i]!.trim()) continue;
      range.setStart(node, i); range.setEnd(node, i + 1);
      const b = range.getBoundingClientRect();
      ctx.fillText(text[i]!, (b.left - r.left + pad) * k, (b.top - r.top + pad) * k + asc);
    }
  }
  const data = ctx.getImageData(0, 0, cw, ch).data;
  const inside: number[] = [];
  for (let i = 3, p = 0; i < data.length; i += 4, p++) if (data[i]! > 120) inside.push(p);
  if (inside.length < 400) return false;
  const n = stage.store.count;
  const pos = new Uint16Array(n * 3), nrm = new Uint8Array(n * 2), col = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const p = inside[(Math.random() * inside.length) | 0]!;
    const px = (p % cw) + Math.random(), py = Math.floor(p / cw) + Math.random();
    pos[i * 3] = Math.round((px / cw) * 65535);
    pos[i * 3 + 1] = Math.round((1 - py / ch) * 65535);
    pos[i * 3 + 2] = (Math.random() * 65535) | 0;
    nrm[i * 2] = 128; nrm[i * 2 + 1] = 128; // normal facing the camera
    // Warm white, with ~11 % ember-coloured grains.
    const b = 0.8 + 0.2 * Math.random();
    const ember = Math.random() < 0.11;
    col[i * 4] = Math.round((ember ? 255 : 243) * b);
    col[i * 4 + 1] = Math.round((ember ? 176 : 238) * b);
    col[i * 4 + 2] = Math.round((ember ? 118 : 230) * b);
    col[i * 4 + 3] = Math.round((px / cw) * 255); // aux channel: x position, for a left-to-right flash
  }
  const ww = ((r.width + pad * 2) / W) * view.width, wh = ((r.height + pad * 2) / H) * view.height;
  const T = THREE_;
  stage.store.add({
    name: 'name',
    meta: { name: 'name', kind: 'builtin', look: { style: 'solid', pointSize: 0.74, maxYaw: 0, maxPitch: 0, pulse: 0.5 } },
    count: n,
    bboxMin: new T.Vector3(-ww / 2, -wh / 2, -0.012),
    bboxSize: new T.Vector3(ww, wh, 0.024),
    pos: new T.BufferAttribute(pos, 3, true),
    nrm: new T.BufferAttribute(nrm, 2, true),
    col: new T.BufferAttribute(col, 4, true),
  });
  nameBox = { left: r.left - pad, top: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2, y0: scrollY };
  return true;
}

/** Resolves once the visitor has passed the entry gate (immediately if there is none). */
let enteredAt = 0;
function entered(): Promise<void> {
  if (!html().classList.contains('at-gate')) return Promise.resolve();
  return new Promise((resolve) => document.addEventListener('site:enter', () => { enteredAt = performance.now(); resolve(); }, { once: true }));
}

/** Intro: particles form the heading, the real text fades in, then the particles move on to the
 *  face. Resolves false if skipped (the swarm then goes straight to the face). */
async function writeName(): Promise<boolean> {
  // `intro-grain` (set by a head script) hides the heading; `intro-name` reveals it. The head
  // script also reveals it on a timer, so a late or failed swarm never keeps the heading hidden.
  const h = html().classList;
  const skip = () => { h.add('intro-name'); return false; };
  if (!h.contains('intro-grain') || h.contains('intro-name')) return false;
  if (!swarm || mode !== 'home' || !desktop() || scrollY > 30 || performance.now() - enteredAt > 3300) return skip();
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 500))]);
  if (scrollY > 30 || h.contains('intro-name') || !buildName()) return skip();
  naming.on = true;
  naming.light = 0.5;
  gsap.to(naming, { light: 1, duration: 1.0, ease: 'power2.out' });
  // Release early if the visitor scrolls.
  const release = () => {
    if (!naming.on) return;
    naming.on = false;
    intro.p = 1;
    h.add('intro-name');
    removeEventListener('scroll', early);
    gsap.delayedCall(1.9, () => { nameBox = null; doNod(); });
  };
  const early = () => { if (scrollY > 60) release(); };
  addEventListener('scroll', early, { passive: true });
  gsap.delayedCall(1.02, () => { h.add('intro-name'); swarm?.flash(0.9, 1); });
  // Switch the underlying journey to the face while the text figure is still shown, so the
  // particles have a target when it is released.
  gsap.delayedCall(1.3, () => { intro.p = 1; swarm?.setJourney(SEQ, 1 + shown, TRAVELS).snapJourney(); });
  gsap.delayedCall(1.72, release);
  return true;
}

function doNod() {
  if (!live || mode !== 'home' || !here[0] || gsap.isTweening(nod)) return;
  gsap.timeline()
    .to(nod, { a: 0.15, duration: 0.3, ease: 'sine.out' })
    .to(nod, { a: -0.035, duration: 0.42, ease: 'sine.inOut' })
    .to(nod, { a: 0, duration: 0.5, ease: 'sine.inOut' });
  audio.hover('figure', W * 0.7);
}

// ---- brain overlay: nodes and threads -----------------------------------------------------------
// A second particle system over the brain: nodes on its surface joined by threads, built from the
// brain's own points so it follows the surface. `think()` flashes a light along the threads, using
// the aux channel as the position along each chain.
const THOUGHT_NODES = 18;
const THOUGHT_CHAIN = 6; // nodes per chain; chains light up simultaneously
function buildThoughts() {
  const brain = stage?.store.get('brain');
  // Needs the fully loaded brain point set.
  if (!sparkStore || !THREE_ || !brain || !brain.done || sparkReady) return;
  const n = sparkStore.count;
  // Positions may be raw uint16 or already normalised 0..1; detect which.
  let hi = 0;
  for (let i = 0; i < brain.count; i += 97) hi = Math.max(hi, brain.pos.getX(i), brain.pos.getY(i), brain.pos.getZ(i));
  const k = hi > 1.5 ? 1 / 65535 : 1;
  const at = (i: number): [number, number, number] => [brain.pos.getX(i) * k, brain.pos.getY(i) * k, brain.pos.getZ(i) * k];
  // Distances in figure units, since the bbox is not a cube.
  const sx = brain.bboxSize.x, sy = brain.bboxSize.y, sz = brain.bboxSize.z;
  const d2 = (a: number[], b: number[]) => ((a[0]! - b[0]!) * sx) ** 2 + ((a[1]! - b[1]!) * sy) ** 2 + ((a[2]! - b[2]!) * sz) ** 2;
  // Farthest-point sampling for evenly spread nodes.
  const cand = Array.from({ length: 2600 }, () => at((Math.random() * brain.count) | 0));
  const nodes = [cand[0]!];
  const far = cand.map((c) => d2(c, nodes[0]!));
  while (nodes.length < THOUGHT_NODES) {
    let best = 0;
    for (let i = 1; i < cand.length; i++) if (far[i]! > far[best]!) best = i;
    nodes.push(cand[best]!);
    for (let i = 0; i < cand.length; i++) far[i] = Math.min(far[i]!, d2(cand[i]!, cand[best]!));
  }
  // Greedy nearest-neighbour path through all nodes, later cut into chains.
  const walk = [nodes[0]!];
  const left = nodes.slice(1);
  while (left.length) {
    const from = walk[walk.length - 1]!;
    let best = 0;
    for (let i = 1; i < left.length; i++) if (d2(left[i]!, from) < d2(left[best]!, from)) best = i;
    walk.push(left.splice(best, 1)[0]!);
  }
  const pos = new Uint16Array(n * 3), nrm = new Uint8Array(n * 2), col = new Uint8Array(n * 4);
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  const c = [0.5, 0.5, 0.5];
  const WAY = 12; // waypoints per thread
  let i = 0;
  const put = (p: number[], lift: number, spread: number, aux: number, bright: number, ember: boolean) => {
    if (i >= n) return;
    // Push slightly outward from the centre so the brain's particles do not occlude it.
    const q = [0, 1, 2].map((a) => c[a]! + (p[a]! - c[a]!) * lift + (gauss() * spread) / [sx, sy, sz][a]!);
    for (let a = 0; a < 3; a++) pos[i * 3 + a] = Math.round(Math.min(1, Math.max(0, q[a]!)) * 65535);
    nrm[i * 2] = 128; nrm[i * 2 + 1] = 128;
    col[i * 4] = Math.round((ember ? 255 : 240) * bright);
    col[i * 4 + 1] = Math.round((ember ? 178 : 232) * bright);
    col[i * 4 + 2] = Math.round((ember ? 120 : 226) * bright);
    col[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, aux)) * 255);
    i++;
  };
  const size = Math.max(sx, sy, sz);
  const perNode = Math.floor((n * 0.2) / THOUGHT_NODES);
  const runs = Math.floor(walk.length / THOUGHT_CHAIN);
  const links = runs * (THOUGHT_CHAIN - 1);
  const perLink = Math.floor((n * 0.8) / links);
  for (let r = 0; r < runs; r++) {
    for (let j = 0; j < THOUGHT_CHAIN; j++) {
      const a = walk[r * THOUGHT_CHAIN + j]!;
      const aux = j / (THOUGHT_CHAIN - 1);
      for (let m = 0; m < perNode; m++) put(a, 1.035, size * 0.011, aux * 0.92 + 0.04, 0.5 + Math.random() * 0.4, Math.random() < 0.55);
      if (j === THOUGHT_CHAIN - 1) continue;
      const b = walk[r * THOUGHT_CHAIN + j + 1]!;
      // Snap waypoints of the straight a-b line to the nearest surface sample so the thread
      // follows the surface.
      const way = [a];
      for (let w = 1; w < WAY; w++) {
        const q = [0, 1, 2].map((x) => a[x]! + (b[x]! - a[x]!) * (w / WAY));
        let best = 0, bd = Infinity;
        for (let i2 = 0; i2 < cand.length; i2++) { const d = d2(cand[i2]!, q); if (d < bd) { bd = d; best = i2; } }
        way.push(cand[best]!);
      }
      way.push(b);
      for (let m = 0; m < perLink; m++) {
        const t = Math.random();
        const f = t * WAY, w = Math.min(WAY - 1, Math.floor(f));
        const p = [0, 1, 2].map((x) => way[w]![x]! + (way[w + 1]![x]! - way[w]![x]!) * (f - w));
        put(p, 1.03, size * 0.003, ((j + t) / (THOUGHT_CHAIN - 1)) * 0.92 + 0.04, 0.1 + Math.random() * 0.12, Math.random() < 0.3);
      }
    }
  }
  while (i < n) put(walk[(Math.random() * walk.length) | 0]!, 1.035, size * 0.011, Math.random(), 0.4, true);
  const T = THREE_;
  const look = brain.meta.look ?? {};
  sparkStore.add({
    name: 'thoughts',
    meta: { name: 'thoughts', kind: 'builtin', pivot: brain.meta.pivot, look: { style: 'sand', pointSize: 0.5, gain: 0.5, maxYaw: look.maxYaw, maxPitch: look.maxPitch, spin: 0, pulse: 0 } },
    count: n,
    bboxMin: brain.bboxMin.clone(),
    bboxSize: brain.bboxSize.clone(),
    pos: new T.BufferAttribute(pos, 3, true),
    nrm: new T.BufferAttribute(nrm, 2, true),
    col: new T.BufferAttribute(col, 4, true),
  });
  spark?.show('thoughts');
  sparkReady = true;
}

/** Copies the brain's pose to the overlay and fades it with the brain's visibility. */
function stepThoughts(dt: number) {
  if (!spark || !swarm) return;
  const on = sparkReady && mode === 'home' && !!here[1] && Math.abs(shown - 1) < 0.12 && !swarm.overridden && swarm.current === 'brain' && gulp.v < 0.01;
  spark.reveal += ((on ? 1 : 0) - spark.reveal) * (1 - Math.exp(-dt * (on ? 1.3 : 7)));
  if (spark.reveal < 0.002) spark.reveal = 0;
  if (!sparkReady) return;
  const b = swarm.pose('brain');
  const p = spark.pose('thoughts');
  p.x = b.x; p.y = b.y; p.z = b.z; p.scale = b.scale; p.rx = b.rx; p.ry = b.ry; p.rz = b.rz;
}

function think(duration = 1.6, strength = 0.5) {
  if (spark && spark.reveal > 0.5) spark.flash(duration, strength);
}

// ---- project images -----------------------------------------------------------------------------
// Particles cannot render small text, so once a project figure has settled the actual screenshot
// fades in over it, and fades out before the particles move again.
let sharpImg: HTMLImageElement | null = null;
let sharpSlot: Slot | null = null;
function focus(y: number, time: number) {
  const name = swarm!.overridden ?? null;
  let slot: Slot | null = null;
  if (name && name === wanted && name.startsWith('shot-') && time - lastOverrideAt > 1.6 && !carry.has(name)
    && (mode === 'page' || Math.abs(shown - Math.round(shown)) < 0.04) && gulp.v < 0.01) {
    let best = Infinity;
    for (const s of slots) {
      if (!s.figures.includes(name)) continue;
      const mid = slotTop(s, y) + s.h / 2;
      if (mid < H * 0.16 || mid > H * 0.94) continue; // mostly off screen
      const away = Math.abs(mid - H / 2);
      if (away < best) { best = away; slot = s; }
    }
  }
  if (slot?.el !== sharpSlot?.el || (slot && sharpImg?.dataset.sharp !== name)) {
    sharpImg?.classList.remove('is-on');
    const img = slot ? slot.el.querySelector<HTMLImageElement>(`.sharp[data-sharp="${name}"]`) : null;
    sharpImg = img; sharpSlot = img ? slot : null;
    if (img) {
      if (!img.getAttribute('src')) img.src = img.dataset.src!;
      img.decode().catch(() => {}).then(() => { if (sharpImg === img) img.classList.add('is-on'); });
    }
  } else if (slot) sharpSlot = slot;
  // Keep the image aligned with the parallaxed figure.
  if (sharpImg && sharpSlot) sharpImg.style.setProperty('--dy', `${(slotTop(sharpSlot, y) - (sharpSlot.top - y)).toFixed(1)}px`);
}

// ---- per-frame update ---------------------------------------------------------------------------

function setHere(i: number, on: boolean) {
  if (here[i] === on) return;
  here[i] = on;
  chaptersM[i]?.el.classList.toggle('is-here', on);
  hereFns.forEach((fn) => fn(i, on));
}

let stillOn = false;
function tick(time: number, deltaMs: number) {
  if (document.hidden) return;
  if (stillOn) { poseStill(); return void (live && stage?.frame(time, Math.min(0.1, deltaMs / 1000))); }
  const dt = Math.min(0.1, deltaMs / 1000);
  const y = scrollY;

  if (mode === 'home' && chaptersM.length) {
    const p = placeAt(y);
    if (Math.abs(p - place) > 0.002) lastScroll = time;
    // Smoothed scroll speed in chapters per second.
    pace += (Math.abs(p - place) / Math.max(dt, 1e-3) - pace) * (1 - Math.exp(-dt * 8));
    place = p;
  }
  // Released drag rotation springs back (damped spring, slight overshoot).
  if (!turn.held) {
    turn.vx += (-24 * turn.x - 7 * turn.vx) * dt; turn.x += turn.vx * dt;
    turn.vy += (-24 * turn.y - 7 * turn.vy) * dt; turn.y += turn.vy * dt;
  }
  // Scroll velocity tilts the figure slightly.
  {
    const speed = (y - lastY) / Math.max(dt, 1e-3);
    const want = Math.max(-0.12, Math.min(0.12, (speed / Math.max(1, H)) * 0.06));
    push += (want - push) * (1 - Math.exp(-dt * 4));
    lastY = y;
  }
  if (mode === 'home' && chaptersM.length) {
    for (let i = 0; i < chaptersM.length; i++) {
      const c = chaptersM[i]!;
      const t = c.top - y, b = c.top + c.h - y;
      const d = t > 0 ? t / H : b < H ? (H - b) / H : 0;
      if (d < 0.42) setHere(i, true); else if (d > 0.58) setHere(i, false);
    }
    const i = Math.round(place);
    if (i !== current) {
      current = i;
      hoverFig = null;
      chapterFns.forEach((fn) => fn(i));
    }
  }

  if (!live || !stage || !swarm) return;
  stepStars(dt);

  // Resolve the override figure for this frame.
  let want: string | null = null;
  if (mode === 'page') {
    if (slots.length > 1) {
      let best = Infinity;
      for (const s of slots) {
        const top = slotTop(s, y);
        if (top > H * 0.88 || top + s.h < H * 0.12) continue;
        const away = Math.abs(top + s.h / 2 - H / 2);
        if (away < best && s.figures[0]) { best = away; pageWant = s.figures[0]; }
      }
    }
    want = pageWant ?? pageFigure;
  }
  else if (naming.on) want = 'name';
  else {
    // Apply the nearest chapter's selection as soon as it is entered, so moving between two
    // selected figures skips the chapters' default figures. Only fast scrolling across several
    // chapters shows the defaults on the way.
    const i = Math.round(place);
    if (Math.abs(place - i) < 0.3 || pace < 1.1) want = hoverFig ?? (sel[i] && sel[i] !== chapters[i]!.figure ? sel[i]! : null);
  }
  if (want !== wanted) {
    const first = wanted === undefined;
    const fast = time - lastOverrideAt < 0.5;
    const fromName = wanted === 'name';
    wanted = want;
    lastOverrideAt = time;
    swarm.override(want, { travel: travelOf(want ?? chapters[Math.round(place)]?.figure ?? null), duration: fromName ? 1.5 : want ? (fast ? 0.9 : 1.25) : 1.05 });
    if (!first) audio.whoosh(0.45);
  }
  // When scrolling stops between chapters, ease to the nearest chapter after 0.7 s so the swarm
  // never rests mid-transition.
  clock = time;
  const rest = time - lastScroll > 0.7;
  shown += ((rest ? Math.round(place) : place) - shown) * (1 - Math.exp(-dt * (rest ? 2.4 : 12)));
  if (mode === 'home') swarm.setJourney(SEQ, intro.p * (1 + shown), TRAVELS);

  layoutPoses(y, dt);
  focus(y, time);
  stepThoughts(dt);

  // Contact form heat (see setup.ts).
  heat += (heatWant - heat) * (1 - Math.exp(-dt * 3));
  // Mid-transition, two figures' particles overlap and additive blending blows out to white
  // (worst for the bright galaxy and black hole), so exposure is reduced while in flight.
  const fr = shown - Math.floor(shown);
  const fly = mode === 'home' ? c01(1 - Math.abs(fr - 0.5) / 0.32) : 0;
  const dim = fly * fly * (3 - 2 * fly) * (shown > 5 ? 0.62 : shown > 4 ? 0.5 : 0.3);
  // Intro: start dim over the heading and brighten as the face forms.
  const dawn = mode !== 'home' ? 1 : naming.on || nameBox ? naming.light : 0.2 + 0.8 * intro.p ** 4;
  swarm.look.exposure = (1 + heat * 0.2 * (mode === 'home' ? c01(1 - Math.abs(place - 6) * 3) : 0)) * (1 - dim) * dawn;
  // No pointer displacement on the face (chapter 0), where it looks like damage.
  swarm.look.pointerForce = 0.05 * (mode === 'home' ? c01(place * 2.5) : 1);
  if (gulp.v > 0.001 || swarm.sink > 0) {
    const bh = swarm.pose('blackhole');
    swarm.sinkPoint.set(bh.x, bh.y, bh.z);
    swarm.sink = gulp.v;
  }
  drawIn(y, dt);

  // Station trail on the galaxy: project marks to screen and draw the path up to the lit station.
  if (trail.root && marks.length) {
    const show = mode === 'home' && Math.abs(place - 5) < 0.22 && !swarm.overridden && swarm.current === 'galaxy';
    if (show) {
      let len = 0;
      const cum: number[] = [];
      for (let k = 0; k < marks.length; k++) {
        const m = marks[k]!;
        const s = stage.toScreen(swarm.worldOf('galaxy', m.local, _v), _s);
        m.x = s.x; m.y = s.y;
        m.el.style.translate = `${s.x.toFixed(1)}px ${s.y.toFixed(1)}px`;
        if (k) len += Math.hypot(m.x - marks[k - 1]!.x, m.y - marks[k - 1]!.y);
        cum.push(len);
      }
      // Catmull-Rom spline through the points, as cubic Bézier segments.
      let d = `M${marks[0]!.x.toFixed(1)} ${marks[0]!.y.toFixed(1)}`;
      for (let k = 0; k < marks.length - 1; k++) {
        const p0 = marks[Math.max(0, k - 1)]!, p1 = marks[k]!, p2 = marks[k + 1]!, p3 = marks[Math.min(marks.length - 1, k + 2)]!;
        d += ` C${(p1.x + (p2.x - p0.x) / 6).toFixed(1)} ${(p1.y + (p2.y - p0.y) / 6).toFixed(1)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)} ${(p2.y - (p3.y - p1.y) / 6).toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
      }
      trail.path?.setAttribute('d', d);
      const want = trail.lit > 0 && len > 0 ? cum[Math.min(marks.length, trail.lit) - 1]! / len : 0;
      trail.drawn += (want - trail.drawn) * (1 - Math.exp(-dt * (want > trail.drawn ? 4.5 : 9)));
      if (trail.path) trail.path.style.strokeDashoffset = (1 - trail.drawn).toFixed(4);
      // Leader line from the hovered station's mark to its row.
      const hot = trail.hot >= 0 && trail.row ? marks.find((m) => m.id === trail.hot) : undefined;
      if (hot && trail.lead && trail.row) {
        const r = trail.row.getBoundingClientRect();
        const tx = r.left - 12, ty = r.top + r.height / 2;
        const mx = (hot.x + tx) / 2;
        trail.lead.setAttribute('d', `M${hot.x.toFixed(1)} ${hot.y.toFixed(1)} C${mx.toFixed(1)} ${hot.y.toFixed(1)} ${mx.toFixed(1)} ${ty.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`);
      }
      trail.lead?.classList.toggle('is-on', !!hot);
    } else trail.drawn += (0 - trail.drawn) * (1 - Math.exp(-dt * 6));
    const on = show ? '1' : '0';
    if (trail.root.dataset.on !== on) trail.root.dataset.on = on;
  }

  // Ray-marched black hole (hole.ts) behind the particle black hole: last chapter and 404 page.
  if (hole) {
    const there = mode === 'home' ? c01((shown - 5.5) / 0.42) : (pageWant ?? pageFigure) === 'blackhole' && !carry.has('blackhole') ? 1 : 0;
    holeOn += (there * (1 - gulp.v * 0.25) - holeOn) * (1 - Math.exp(-dt * (there > holeOn ? 2.2 : 5)));
    const near = holeOn > 0.01;
    const k = 1 - Math.exp(-dt * 3);
    lean.x += ((near && stage.pointerActive ? stage.pointer.x * 0.09 : 0) - lean.x) * k;
    lean.y += ((near && stage.pointerActive ? -stage.pointer.y * 0.12 : 0) - lean.y) * k;
    const f = stage.store.get('blackhole');
    const p = swarm.pose('blackhole');
    hole.update({
      x: p.x, y: p.y, radius: f ? (f.bboxSize.x / 2) * p.scale : 0, tilt: p.rx, roll: p.rz,
      time, heat: Math.min(1, heat + gulp.v * 0.6 + suck * 0.35), presence: f ? holeOn : 0, px: H / view.height,
    });
  }
  // Shooting stars, suppressed during the intro and the end-of-page pull.
  shooter?.update(dt, view, naming.on || nameBox !== null || suck > 0.4);

  stage.frame(time, dt);

  if (energyTick % 12 === 0) slotsLive();
  if (++energyTick % 6 === 0) {
    const e = Math.min(1, swarm.energy);
    if (Math.abs(e - lastEnergy) > 0.01) { lastEnergy = e; audio.energy(e); }
    const max = document.documentElement.scrollHeight - H;
    if (mode === 'home' && max > 0) audio.progress(c01(y / max));
  }

  // Adaptive resolution: lower the DPR cap after sustained slow frames.
  slow += deltaMs > 24 ? 1 : -0.5;
  if (slow < 0) slow = 0;
  if (slow > 70 && dprCap > 1) {
    dprCap = Math.max(1, dprCap - 0.25);
    (stage as unknown as { maxDpr: number }).maxDpr = dprCap;
    stage.resize();
    slow = 0;
  }
}

// ---- pages -------------------------------------------------------------------------------------

function page() {
  if (stillOn) return;
  const root = document.querySelector<HTMLElement>('[data-figure-page]');
  const wasMode = mode;
  mode = document.querySelector('[data-home]') ? 'home' : 'page';
  pageFigure = mode === 'page' ? root?.dataset.figurePage ?? 'sky' : null;
  pageWant = null;
  here.length = 0;
  current = -1;
  hoverFig = null;
  heatWant = 0;
  // DOM order is oldest first (galaxy core outwards), which is the trail order.
  marks = [...document.querySelectorAll<HTMLElement>('[data-mark]')]
    .map((el) => ({ el, id: Number(el.dataset.mark), local: [0, 0, 0] as [number, number, number], x: 0, y: 0 }));
  trail.root = document.querySelector<HTMLElement>('[data-trail]');
  trail.path = document.querySelector<SVGPathElement>('[data-trail-path]');
  trail.lead = document.querySelector<SVGPathElement>('[data-trail-lead]');
  trail.lit = 0; trail.drawn = 0; trail.hot = -1; trail.row = null;
  if (naming.on || nameBox) { naming.on = false; nameBox = null; intro.p = 1; }
  // Remember the current figure's pose so it can glide to its slot on the new page.
  if (swarm && live) {
    const shown = swarm.overridden ?? swarm.current;
    const p = swarm.pose(shown);
    carry.clear();
    carry.set(shown, { x: p.x, y: p.y, scale: p.scale, t: 0 });
  }
  measure();
  slotsLive(true);
  place = mode === 'home' ? placeAt(scrollY) : 0;
  shown = place;
  if (swarm && mode === 'home') {
    if (wasMode === 'page' || intro.p === 0) {
      // Returning home from another page: snap the journey to the current place.
      if (live && wanted !== undefined && wanted !== null) { intro.p = 1; shown = place; swarm.setJourney(SEQ, 1 + place, TRAVELS).snapJourney(); }
    }
  }
  resolveMarks();
  const ro = new ResizeObserver(() => { measure(); });
  ro.observe(document.body);
  return () => ro.disconnect();
}

function resolveMarks() {
  const meta = stage?.store.meta('galaxy');
  if (!meta?.anchors) return;
  for (const m of marks) {
    const a = meta.anchors.find((x) => x.id === m.id);
    if (a) m.local = a.position;
  }
}

// ---- start -------------------------------------------------------------------------------------

// Per-figure look overrides, applied to the manifest entry so they take effect before the figure's
// data has loaded. Discs rotate via the engine's in-plane orbit (the black hole's upright arcs are
// excluded via orbitMaxY); the galaxy uses a slow orbit instead of spin, because spinning a tilted
// disc around the vertical axis would make it wobble.
function calm(name: string) {
  const look = stage?.store.meta(name)?.look as { orbit?: number; spin?: number; orbitMinR?: number; orbitMaxY?: number } | undefined;
  if (!look) return;
  // With the ray-marched hole behind it (hole.ts) the particles are dimmed and do not follow the pointer.
  if (name === 'blackhole') { look.orbitMinR ??= 0.36; look.orbitMaxY ??= 0.03; Object.assign(look, { gain: hole ? 0.34 : 0.5, maxYaw: 0, maxPitch: 0 }); }
  if (name === 'stack') (look as { gain?: number }).gain = 0.72;
  if (name === 'galaxy') { look.orbit = 0.022; look.spin = 0; }
  // No spin: the brain only sways (layoutPoses) so its back never shows.
  if (name === 'brain') { look.spin = 0; buildThoughts(); }
  // Project images stay nearly flat so the screenshot overlay lines up.
  if (name.startsWith('shot-')) { const l = look as { maxYaw?: number; maxPitch?: number }; l.maxYaw = 0.05; l.maxPitch = 0.035; }
  // Subtle pointer following; dragging can rotate further (turnMax).
  if (name === 'face') { const l = look as { maxYaw?: number; maxPitch?: number }; l.maxYaw = 0.6; l.maxPitch = 0.2; }
}

async function boot(host: HTMLElement) {
  const [{ Stage, FigureStore }, three] = await Promise.all([import('../swarm'), import('three')]);
  THREE_ = three;
  _v = new three.Vector3();
  const canvas = document.createElement('canvas');
  canvas.className = 'gl-canvas';
  host.appendChild(canvas);
  const phone = matchMedia('(max-width: 800px), (pointer: coarse)').matches;
  dprCap = phone ? 1.75 : 2;
  stage = new Stage({ canvas, base: '/figures/', maxDpr: dprCap });
  const post = stage.post;
  if (post) {
    post.look.background.set(0x030409);
    post.look.backgroundCore.set(0x0a0c16);
    post.look.vignette = 0.42;
  }
  swarm = stage.addSwarm({ initial: 'sky' });
  swarm.reveal = 0;
  swarm.look.accent.setRGB(1.0, 0.6, 0.3);
  sparkStore = stage.store.tier === '32k' ? stage.store : new FigureStore({ tier: '32k', base: '/figures/' });
  spark = stage.addSwarm({ seed: 9, initial: 'cloud', store: sparkStore });
  spark.reveal = 0;
  swarm.look.pointerRadius = 0.2;
  swarm.look.pointerForce = 0.05;
  swarm.attentionAmount = ATTENTION;
  spark.attentionAmount = ATTENTION;
  spark.look.pointerForce = 0;
  spark.look.accent.setRGB(1.0, 0.62, 0.32);
  view = stage.view();
  addEventListener('resize', () => { stage!.resize(); measure(); });

  const still = new URLSearchParams(location.search).get('still');
  if (still) return void stillMode(still);
  // Optional lazy modules; the particle scene works without them.
  void import('./hole').then(({ createHole }) => {
    if (!stage) return;
    hole = createHole(stage.renderer, { phone });
    stage.scene.add(hole.object);
    calm('blackhole');
  }).catch(() => {});
  void import('./shooter').then(({ createShooter }) => { if (stage) shooter = createShooter(stage.scene); }).catch(() => {});

  const home = mode === 'home';
  const firstName = home ? chapters[Math.round(place)]!.figure : pageFigure ?? 'sky';
  const store = stage.store;
  // Load figures sequentially (first visible figure, then chapter order) without blocking; the
  // engine shows partially loaded figures progressively.
  const names = [...new Set([firstName, ...chapters.map((c) => c.figure), 'watch', 'villa', 'dumbbell', 'desk', 'chart', 'window', 'stack', 'rack', 'shot-corelation', 'shot-kati-schepis', 'shot-ronin', 'shot-lacuna', 'shot-daytona'])].filter((n) => n !== 'sky');
  void store.init().then(() => { names.forEach(calm); resolveMarks(); }).catch(() => {});
  void (async () => {
    for (const name of names) {
      try { await store.load(name); } catch { lose(name); continue; }
      // Again once fully loaded, for setup that needs all points (buildThoughts).
      calm(name);
    }
  })();
  if (stage.sky) stage.sky.shown = 0;
  stars.name = firstName === 'sky' ? '' : firstName;
  stars.on = true;

  measure();
  live = true;
  slotsLive();
  html().classList.add('gl-on');
  gsap.to(swarm, { reveal: 1, duration: 1.4, ease: 'power2.out' });
  // Intro on the home page: written heading (writeName) or straight to the face, then a nod.
  if (home && mode === 'home') {
    // Wait until the face's data has started streaming (not until complete), max 7 s.
    const open = Promise.race([store.open(firstName).then(() => {}, () => {}), new Promise<void>((r) => setTimeout(r, 7000))]);
    void entered().then(async () => {
      await open;
      if (mode !== 'home' || (await writeName())) return;
      // If the face is still loading, use a short transition and nod once it is complete.
      const arriving = !store.has(firstName);
      gsap.to(intro, { p: 1, duration: arriving ? 0.8 : 1.9, ease: 'power2.inOut', delay: 0.1 });
      if (arriving) void store.load(firstName).then(() => gsap.delayedCall(1.3, doNod), () => {});
      else gsap.delayedCall(2.4, doNod);
    });
  } else intro.p = 0;
}

/** Marks a figure as failed: its static fallback stays and stepStars stops waiting for it. */
function lose(name: string) {
  lost.add(name);
  if (name === stars.name) stars.lost = true;
  for (const s of slots) if (s.figures[0] === name) delete s.el.dataset.live;
}

/** Fades stars in with the first figure's load progress: at most 1/1.4 per second, at least
 *  10 % early on, and fully by ~10 s or if loading fails. */
function stepStars(dt: number) {
  const sky = stage?.sky;
  if (!stars.on || !sky) return;
  stars.t += dt;
  const f = stars.name ? stage!.store.get(stars.name) : undefined;
  const have = !stars.name || stars.lost || f?.done ? 1 : f?.have ?? 0;
  const want = Math.max(have, Math.min(0.1, stars.t * 0.4), (stars.t - 8.6) / 1.4);
  stars.v = Math.min(1, stars.v + Math.min(Math.max(0, want - stars.v), dt / 1.4));
  sky.shown = stars.v;
  if (stars.v >= 1) stars.on = false;
}

/** `?still=<name>` mode used by scripts/stills.mjs to render static fallback images. */
async function stillMode(name: string) {
  if (!stage || !swarm) return;
  stillOn = true;
  html().classList.add('still-mode', 'gl-on');
  mode = 'page'; pageFigure = null;
  slots = []; chaptersM = [];
  if (stage.sky) stage.sky.fade = 0;
  if (stage.post) { stage.post.look.vignette = 0; stage.post.look.background.set(0x000000); stage.post.look.backgroundCore.set(0x000000); stage.post.look.grain = 0; }
  await stage.store.ensure(name === 'sky' ? [] : [name]).catch(() => {});
  const f = stage.store.get(name);
  calm(name);
  swarm.show(name);
  swarm.attentionAmount = 0;
  swarm.look.pointerForce = 0;
  stillName = name;
  // Exposes the figure's aspect ratio so the script can size the window to match.
  if (f) { const [bx, by] = boxOf(name, f); html().dataset.aspect = String(bx / by); }
  addEventListener('resize', () => stage?.resize());
  poseStill();
  swarm.reveal = 1;
  live = true;
  wanted = null;
  (window as unknown as { stillReady: () => void }).stillReady = () => setTimeout(() => { html().dataset.still = 'ready'; }, 1800);
}
let stillName = '';
const STILL_AIR = 0.86; // 1 / 1.163 in site.css (.still)
function poseStill() {
  const f = stage?.store.get(stillName);
  if (!f || !swarm || !stage) return;
  const v = stage.view();
  // ?rx= ?ry= ?rz= ?fill= override the pose for testing.
  const q = new URLSearchParams(location.search);
  const num = (k: string, d?: number) => (q.has(k) ? Number(q.get(k)) : d);
  const t = { ...TUNE[stillName], rx: num('rx', TUNE[stillName]?.rx), ry: num('ry', TUNE[stillName]?.ry), rz: num('rz', TUNE[stillName]?.rz), fill: num('fill', TUNE[stillName]?.fill) };
  const [bx, by] = boxOf(stillName, f);
  swarm.setPose(stillName, { x: (t.dx ?? 0) * v.width * STILL_AIR, y: (t.dy ?? 0) * v.height * STILL_AIR, rx: t.rx ?? 0, ry: t.ry ?? 0, rz: t.rz ?? 0, scale: Math.min(v.width / bx, v.height / by) * (t.fill ?? 1) * STILL_AIR });
}

function seen(img: HTMLElement) {
  if (img.offsetParent === null || Number(getComputedStyle(img).opacity) < 0.02) return false;
  const r = img.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight;
}

/** Hands slots over from static fallback images to the swarm. A still that is already visible
 *  stays until its figure is fully loaded, then fades out; figures that failed keep their still. */
function slotsLive(atOnce = false) {
  if (!stage || !live || failed) return;
  for (const s of slots) {
    if (s.el.dataset.live) continue;
    const name = s.figures[0];
    if (!name) continue;
    if (lost.has(name) && !stage.store.get(name)) { html().classList.add('wait'); continue; }
    const img = s.el.querySelector<HTMLElement>('.still');
    if (atOnce || !img || !seen(img)) { s.el.dataset.live = '1'; continue; }
    // `wait` keeps stills visible while their slot is not live.
    html().classList.add('wait');
    if (!stage.store.has(name)) continue;
    if (mode === 'home' && name === chapters[0]!.figure && intro.p < 0.8) continue;
    s.el.dataset.live = 'soon';
    gsap.to(img, { opacity: 0, duration: 0.8, ease: 'power2.out', onComplete: () => { s.el.dataset.live = '1'; gsap.set(img, { clearProps: 'opacity' }); } });
  }
}

let _v: import('three').Vector3;
const _s = { x: 0, y: 0, visible: true };

export const companion = {
  /** Call once. Decides whether WebGL can run, starts the ticker and boots the engine. */
  start() {
    const host = document.getElementById('gl');
    const save = (navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData;
    const still = new URLSearchParams(location.search).has('still');
    const gl = !!host && (still || (!save && !prefersReducedMotion())) && glSupported();
    html().classList.toggle('no-gl', !gl);
    onPage(page);
    gsap.ticker.add(tick);
    if (!gl) { failed = true; html().classList.add('intro-name'); return; }
    // Fallback: show stills if the engine has not started after 8 s.
    if (!still) setTimeout(() => { if (!live) html().classList.add('wait'); }, 8000);
    // Boot immediately rather than on window load, which delays it a lot on slow connections.
    void boot(host!).catch((err) => {
      console.warn('The swarm could not start; the stills stay.', err);
      failed = true; live = false;
      html().classList.add('no-gl', 'intro-name');
      html().classList.remove('gl-on');
    });
  },
  get place() { return place; },
  get chapter() { return current; },
  onChapter(fn: (i: number) => void) { chapterFns.add(fn); return () => chapterFns.delete(fn); },
  onHere(fn: (i: number, on: boolean) => void) { hereFns.add(fn); return () => hereFns.delete(fn); },
  /** Sets the selected figure of a chapter (interest, tool group, project). */
  select(chapter: number, figure: string | null) {
    sel[chapter] = figure;
    const slot = chaptersM[chapter]?.el.querySelector<HTMLImageElement>('[data-slot] img.still');
    if (slot && figure) slot.src = `/stills/${figure}.webp`;
  },
  /** Temporary figure while an element is hovered; null to clear. */
  hover(figure: string | null) { hoverFig = figure; },
  flash(duration = 1.1, strength = 1) { swarm?.flash(duration, strength); },
  /** Ring pulse from the pointer. */
  ring(strength = 1) { if (live) stage?.pulse(strength); },
  /** Ring pulse from a galaxy station (anchor id). */
  ringAt(id: number, strength = 0.6) {
    const m = marks.find((x) => Number(x.el.dataset.mark) === id);
    if (!m || !swarm || !live || swarm.current !== 'galaxy') return;
    swarm.pulse(swarm.worldOf('galaxy', m.local, new THREE_!.Vector3()), strength);
  },
  wave: doNod,
  /** Number of lit stations; the trail is drawn up to the last one. */
  trailLit(n: number) { trail.lit = n; },
  shoot() { if (live && !failed) shooter?.fire(view); },
  /** Hovered station (anchor id and its row element), or -1. */
  station(id: number, row: HTMLElement | null = null) { trail.hot = id; trail.row = row; },
  /** Pulse before navigating to a project; resolves after a short delay. */
  press(): Promise<void> {
    if (!live || failed) return Promise.resolve();
    stage?.pulse(0.7);
    return new Promise((resolve) => { gsap.delayedCall(0.22, resolve); });
  },
  think,
  /** Black hole centre and radius in viewport px, or null when not shown. */
  holeAt(): { x: number; y: number; r: number } | null {
    const f = stage?.store.get('blackhole');
    if (!live || failed || !swarm || !f || mode !== 'home' || Math.abs(shown - 6) > 0.3) return null;
    const p = swarm.pose('blackhole');
    return { x: (p.x / view.width + 0.5) * W, y: (0.5 - p.y / view.height) * H, r: ((f.bboxSize.x / 2) * p.scale / view.width) * W };
  },
  /** Black hole intensity 0..1, driven by the contact form. */
  heat(v: number) { heatWant = v; },
  /** Pull the swarm into the black hole (amount 0..1). */
  swallow(amount = 1, duration = 1.6) { return gsap.to(gulp, { v: amount, duration, ease: 'power2.in', overwrite: true }); },
  release(duration = 2.4) { return gsap.to(gulp, { v: 0, duration, ease: 'power2.out', overwrite: true }); },
  remeasure: measure,
  /** Whether the current figure can be drag-rotated. */
  canTurn() {
    const name = swarm ? swarm.overridden ?? swarm.current : '';
    return live && !failed && !!name && name !== 'name' && name !== 'sky' && !name.startsWith('shot-');
  },
  /** Start (true) or end (false) a drag rotation. */
  hold(v: boolean) {
    turn.held = v;
    if (!v) return;
    turn.vx = 0; turn.vy = 0;
    // Per-figure rotation limit: relief-like figures reveal their open back early.
    const name = swarm ? swarm.overridden ?? swarm.current : '';
    const look = stage?.store.get(name)?.meta.look as { maxYaw?: number } | undefined;
    turnMax = name === 'face' ? 1.3 : name === 'galaxy' || name === 'blackhole' ? 0.6 : Math.max(0.5, Math.min(1.0, (look?.maxYaw ?? 0.5) * 2));
    rawY = turn.y; rawX = turn.x;
  },
  /** Rotate the held figure by yaw/pitch (rad); tanh soft-limits it at turnMax. */
  turnBy(yaw: number, pitch: number) {
    rawY += yaw; rawX += pitch;
    turn.y = turnMax * Math.tanh(rawY / turnMax);
    turn.x = 0.4 * Math.tanh(rawX / 0.4);
  },
};
