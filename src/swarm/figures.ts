// Figures: fixed-size clouds of coloured points the swarm morphs between.
// SWM1 file: 32-byte header (magic, uint32 count, float32 bbox min/max), then 12-byte records
// (uint16 x3 position, uint8 x2 octahedral normal, uint8 x4 rgb + aux). Little-endian.
// Built-in figures (sky, cloud) are generated here.
import * as THREE from 'three';

export type Tier = '32k' | '131k';
export const TIER_COUNT: Record<Tier, number> = { '32k': 32768, '131k': 131072 };

export type Look = {
  /** 'solid' = opaque coloured grains that read as a surface, 'sand' = glowing additive grains. */
  style?: 'solid' | 'sand';
  /** Relative grain size, 1 = default. */
  pointSize?: number;
  /** How far the figure may turn before its open back shows (radians). */
  maxYaw?: number;
  maxPitch?: number;
  /** Idle turn around the y axis, rad/s. */
  spin?: number;
  /** 0..1: differential rotation around the local y axis (disks). */
  orbit?: number;
  /** The orbit only moves points at least this far from the y axis … */
  orbitMinR?: number;
  /** … and at most this far from the disk plane. */
  orbitMaxY?: number;
  /** 0..1: strength of the light that travels along `aux`. */
  pulse?: number;
  /** Brightness of this figure, 1 = as stored. Lower it for dense glowing figures. */
  gain?: number;
};

export type FigureMeta = {
  name: string;
  files?: Partial<Record<Tier, string>>;
  kind?: 'image' | 'model' | 'procedural' | 'builtin';
  order?: 'morton' | 'param';
  look?: Look;
  aspect?: number;
  pivot?: [number, number, number];
  anchors?: { id: number; position: [number, number, number] }[];
  credit?: string | null;
  license?: string;
  source?: string;
  notes?: string;
};

export type Figure = {
  name: string;
  meta: FigureMeta;
  count: number;
  bboxMin: THREE.Vector3;
  bboxSize: THREE.Vector3;
  pos: THREE.BufferAttribute; // uint16 x3, normalised
  nrm: THREE.BufferAttribute; // uint8 x2, normalised (octahedral)
  col: THREE.BufferAttribute; // uint8 x4, normalised (rgb + aux)
  /**
   * 0..1: share of points loaded (0 … have * count; the rest are zero). Files are stored in
   * scatter order, so any prefix covers the whole figure evenly.
   */
  have: number;
  /** True when every point is loaded. */
  done: boolean;
};
/** Input of `FigureStore.add`; `have` and `done` are set there. */
export type FigureInit = Omit<Figure, 'have' | 'done'> & Partial<Pick<Figure, 'have' | 'done'>>;

const HEADER = 32;
const RECORD = 12;
/** How often a loading figure uploads new points to the GPU (milliseconds). */
const FLUSH_MS = 120;
/** How long a failed load is cached before it is retried (milliseconds). */
const RETRY_MS = 4000;

export function parseSwm(buf: ArrayBuffer, name: string, meta: FigureMeta, want: number): Figure {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'SWM1') throw new Error(`${name}: not a SWM1 file`);
  const n = dv.getUint32(4, true);
  const min = new THREE.Vector3(dv.getFloat32(8, true), dv.getFloat32(12, true), dv.getFloat32(16, true));
  const max = new THREE.Vector3(dv.getFloat32(20, true), dv.getFloat32(24, true), dv.getFloat32(28, true));
  if (buf.byteLength < HEADER + n * RECORD) throw new Error(`${name}: file is cut short`);
  const pos = new Uint16Array(want * 3);
  const nrm = new Uint8Array(want * 2);
  const col = new Uint8Array(want * 4);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < want; i++) {
    // A file with another count is resampled by index, so a wrong tier still shows something.
    const s = n === want ? i : Math.min(n - 1, Math.floor((i * n) / want));
    const o = HEADER + s * RECORD;
    pos[i * 3] = dv.getUint16(o, true);
    pos[i * 3 + 1] = dv.getUint16(o + 2, true);
    pos[i * 3 + 2] = dv.getUint16(o + 4, true);
    nrm[i * 2] = bytes[o + 6];
    nrm[i * 2 + 1] = bytes[o + 7];
    col[i * 4] = bytes[o + 8];
    col[i * 4 + 1] = bytes[o + 9];
    col[i * 4 + 2] = bytes[o + 10];
    col[i * 4 + 3] = bytes[o + 11];
  }
  return {
    name,
    meta,
    count: want,
    bboxMin: min,
    bboxSize: max.clone().sub(min),
    pos: new THREE.BufferAttribute(pos, 3, true),
    nrm: new THREE.BufferAttribute(nrm, 2, true),
    col: new THREE.BufferAttribute(col, 4, true),
    have: 1,
    done: true,
  };
}

function readHeader(head: Uint8Array, name: string) {
  const dv = new DataView(head.buffer, head.byteOffset, HEADER);
  if (String.fromCharCode(head[0], head[1], head[2], head[3]) !== 'SWM1') throw new Error(`${name}: not a SWM1 file`);
  return {
    n: dv.getUint32(4, true),
    min: new THREE.Vector3(dv.getFloat32(8, true), dv.getFloat32(12, true), dv.getFloat32(16, true)),
    max: new THREE.Vector3(dv.getFloat32(20, true), dv.getFloat32(24, true), dv.getFloat32(28, true)),
  };
}

// Small deterministic random generator, so built-in figures look the same on every visit.
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function octEncode(x: number, y: number, z: number): [number, number] {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let px = x / l;
  let py = y / l;
  if (z < 0) {
    const ox = (1 - Math.abs(py)) * (px >= 0 ? 1 : -1);
    const oy = (1 - Math.abs(px)) * (py >= 0 ? 1 : -1);
    px = ox;
    py = oy;
  }
  return [Math.round((px * 0.5 + 0.5) * 255), Math.round((py * 0.5 + 0.5) * 255)];
}

type Gen = (i: number, rnd: () => number, out: { p: number[]; n: number[]; c: number[]; aux: number }) => void;

function build(name: string, count: number, extent: number, look: Look, gen: Gen, seed = 7): Figure {
  const rnd = mulberry(seed);
  const pos = new Uint16Array(count * 3);
  const nrm = new Uint8Array(count * 2);
  const col = new Uint8Array(count * 4);
  const out = { p: [0, 0, 0], n: [0, 0, 1], c: [1, 1, 1], aux: 0 };
  const q = (v: number) => Math.max(0, Math.min(65535, Math.round(((v + extent) / (2 * extent)) * 65535)));
  for (let i = 0; i < count; i++) {
    gen(i, rnd, out);
    pos[i * 3] = q(out.p[0]);
    pos[i * 3 + 1] = q(out.p[1]);
    pos[i * 3 + 2] = q(out.p[2]);
    const [a, b] = octEncode(out.n[0], out.n[1], out.n[2]);
    nrm[i * 2] = a;
    nrm[i * 2 + 1] = b;
    col[i * 4] = Math.round(Math.min(1, out.c[0]) * 255);
    col[i * 4 + 1] = Math.round(Math.min(1, out.c[1]) * 255);
    col[i * 4 + 2] = Math.round(Math.min(1, out.c[2]) * 255);
    col[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, out.aux)) * 255);
  }
  return {
    name,
    meta: { name, kind: 'builtin', look },
    count,
    bboxMin: new THREE.Vector3(-extent, -extent, -extent),
    bboxSize: new THREE.Vector3(2 * extent, 2 * extent, 2 * extent),
    pos: new THREE.BufferAttribute(pos, 3, true),
    nrm: new THREE.BufferAttribute(nrm, 2, true),
    col: new THREE.BufferAttribute(col, 4, true),
    have: 1,
    done: true,
  };
}

const STAR_TINTS = [
  [0.72, 0.82, 1.0],
  [1.0, 0.96, 0.9],
  [1.0, 0.84, 0.66],
  [0.86, 0.9, 1.0],
  [1.0, 0.74, 0.58],
];

/** Stars all around: the swarm at rest, before it gathers into a figure. */
export function skyFigure(count: number, radius = 9): Figure {
  return build('sky', count, radius, { style: 'sand', pointSize: 1.5 }, (_i, rnd, o) => {
    // A thick shell with a denser band, so it reads as a sky with a milky way and not as a ball.
    const u = rnd() * 2 - 1;
    const band = rnd() < 0.45 ? u * 0.28 : u;
    const th = rnd() * Math.PI * 2;
    const r = radius * (0.42 + 0.58 * Math.cbrt(rnd()));
    const s = Math.sqrt(Math.max(0, 1 - band * band));
    o.p = [r * s * Math.cos(th), r * band, r * s * Math.sin(th)];
    o.n = [-o.p[0] / r, -o.p[1] / r, -o.p[2] / r];
    const t = STAR_TINTS[Math.floor(rnd() * STAR_TINTS.length)];
    const b = 0.25 + 0.75 * Math.pow(rnd(), 3);
    o.c = [t[0] * b, t[1] * b, t[2] * b];
    o.aux = rnd();
  }, 11);
}

/** A soft ball of dust: a neutral resting shape. */
export function cloudFigure(count: number, radius = 0.9): Figure {
  return build('cloud', count, radius * 1.6, { style: 'sand', pointSize: 1.1, spin: 0.05 }, (_i, rnd, o) => {
    const u = rnd() * 2 - 1;
    const th = rnd() * Math.PI * 2;
    const r = radius * Math.pow(rnd(), 0.6) * (0.75 + 0.5 * rnd());
    const s = Math.sqrt(1 - u * u);
    o.p = [r * s * Math.cos(th), r * u * 0.8, r * s * Math.sin(th)];
    const l = Math.hypot(o.p[0], o.p[1], o.p[2]) || 1;
    o.n = [o.p[0] / l, o.p[1] / l, o.p[2] / l];
    const t = STAR_TINTS[Math.floor(rnd() * STAR_TINTS.length)];
    const b = 0.35 + 0.65 * rnd();
    o.c = [t[0] * b, t[1] * b, t[2] * b];
    o.aux = l / radius;
  }, 23);
}

export class FigureStore {
  readonly tier: Tier;
  readonly count: number;
  readonly base: string;
  private metas = new Map<string, FigureMeta>();
  private figures = new Map<string, Figure>();
  private pending = new Map<string, Promise<Figure>>();
  private opening = new Map<string, Promise<Figure>>();
  private manifest: Promise<void> | null = null;

  constructor(opts: { tier: Tier; base?: string }) {
    this.tier = opts.tier;
    this.count = TIER_COUNT[opts.tier];
    this.base = (opts.base ?? '/figures/').replace(/\/?$/, '/');
    this.add(skyFigure(this.count));
    this.add(cloudFigure(this.count));
  }

  /** Adds a complete figure made in code. */
  add(f: FigureInit) {
    const fig = f as Figure;
    fig.have = 1;
    fig.done = true;
    this.figures.set(fig.name, fig);
    this.metas.set(fig.name, fig.meta);
  }

  init(): Promise<void> {
    if (!this.manifest) {
      const m = fetch(this.base + 'figures.json')
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('figures.json ' + r.status))))
        .then((j: { figures: FigureMeta[] }) => {
          for (const f of j.figures) if (!this.metas.has(f.name) || this.metas.get(f.name)!.kind !== 'builtin') this.metas.set(f.name, f);
        });
      // On failure, the next load retries the manifest.
      m.catch(() => {
        if (this.manifest === m) this.manifest = null;
      });
      this.manifest = m;
    }
    return this.manifest;
  }

  meta(name: string) {
    return this.metas.get(name);
  }
  /**
   * The figure once its file header has arrived; it may still be loading (see `have`, `done`).
   * Undefined before that or if it was never requested.
   */
  get(name: string) {
    return this.figures.get(name);
  }
  has(name: string) {
    return this.figures.get(name)?.done === true;
  }

  /**
   * Loads a figure once. Resolves with the complete figure; rejects if it is unknown or the
   * download fails. While loading, `get(name)` already returns the partial figure.
   */
  load(name: string): Promise<Figure> {
    const have = this.figures.get(name);
    if (have?.done) return Promise.resolve(have);
    let p = this.pending.get(name);
    if (!p) {
      let opened: (f: Figure) => void = () => {};
      const head = new Promise<Figure>((resolve) => (opened = resolve));
      const whole = this.init().then(() => this.stream(name, opened));
      p = whole;
      const open = Promise.race([head, whole]);
      open.catch(() => {});
      this.pending.set(name, whole);
      this.opening.set(name, open);
      const forget = () => {
        if (this.pending.get(name) === whole) this.pending.delete(name);
        if (this.opening.get(name) === open) this.opening.delete(name);
      };
      // Keep a failed promise for RETRY_MS so callers do not refetch every frame.
      whole.then(forget, () => setTimeout(forget, RETRY_MS));
    }
    return p;
  }

  /** Resolves as soon as the figure can be shown (header parsed, points streaming). Rejects like `load`. */
  open(name: string): Promise<Figure> {
    const have = this.figures.get(name);
    if (have) return Promise.resolve(have);
    const whole = this.load(name);
    return this.opening.get(name) ?? whole;
  }

  private async stream(name: string, opened: (f: Figure) => void): Promise<Figure> {
    const meta = this.metas.get(name);
    const file = meta?.files?.[this.tier] ?? meta?.files?.['131k'] ?? meta?.files?.['32k'];
    if (!meta || !file) throw new Error(`figure "${name}" is not in the manifest`);
    const res = await fetch(this.base + file);
    if (!res.ok) throw new Error(`figure "${name}": ${res.status}`);
    const want = this.count;
    const reader = res.body?.getReader();
    if (!reader) {
      // No readable stream: parse the whole file at once.
      const fig = parseSwm(await res.arrayBuffer(), name, meta, want);
      this.figures.set(name, fig);
      return fig;
    }

    const head = new Uint8Array(HEADER);
    let headN = 0;
    let fig: Figure | null = null;
    // A file with a different point count is buffered whole and resampled when complete.
    let whole: Uint8Array<ArrayBuffer> | null = null;
    let wholeN = 0;
    let pos = new Uint16Array(0);
    let nrm = new Uint8Array(0);
    let col = new Uint8Array(0);
    const part = new Uint8Array(RECORD); // record split across two chunks
    let partN = 0;
    let got = 0; // records parsed
    let sent = 0; // records uploaded to the GPU
    let last = -1e9;
    const put = (b: Uint8Array, o: number) => {
      const i = got++;
      pos[i * 3] = b[o] | (b[o + 1] << 8);
      pos[i * 3 + 1] = b[o + 2] | (b[o + 3] << 8);
      pos[i * 3 + 2] = b[o + 4] | (b[o + 5] << 8);
      nrm[i * 2] = b[o + 6];
      nrm[i * 2 + 1] = b[o + 7];
      col[i * 4] = b[o + 8];
      col[i * 4 + 1] = b[o + 9];
      col[i * 4 + 2] = b[o + 10];
      col[i * 4 + 3] = b[o + 11];
    };
    // Upload only the new range. If the previous range was not uploaded yet (figure not on
    // screen), extend it instead of adding another.
    const grow = (a: THREE.BufferAttribute, from: number, to: number) => {
      const r = a.updateRanges[0];
      if (r) r.count = to * a.itemSize - r.start;
      else a.addUpdateRange(from * a.itemSize, (to - from) * a.itemSize);
      a.needsUpdate = true;
    };
    const flush = () => {
      if (!fig || got === sent) return;
      grow(fig.pos, sent, got);
      grow(fig.nrm, sent, got);
      grow(fig.col, sent, got);
      sent = got;
      fig.have = got / want;
      last = performance.now();
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const end = value.length;
        let o = 0;
        if (headN < HEADER) {
          const k = Math.min(HEADER - headN, end);
          head.set(value.subarray(0, k), headN);
          headN += k;
          o = k;
          if (headN < HEADER) continue;
          const h = readHeader(head, name);
          if (h.n !== want) {
            if (h.n < 1 || h.n > 4194304) throw new Error(`${name}: ${h.n} points cannot be right`);
            whole = new Uint8Array(HEADER + h.n * RECORD);
            whole.set(head);
            wholeN = HEADER;
          } else {
            pos = new Uint16Array(want * 3);
            nrm = new Uint8Array(want * 2);
            col = new Uint8Array(want * 4);
            fig = {
              name,
              meta,
              count: want,
              bboxMin: h.min,
              bboxSize: h.max.clone().sub(h.min),
              pos: new THREE.BufferAttribute(pos, 3, true),
              nrm: new THREE.BufferAttribute(nrm, 2, true),
              col: new THREE.BufferAttribute(col, 4, true),
              have: 0,
              done: false,
            };
            this.figures.set(name, fig);
            opened(fig);
          }
        }
        if (whole) {
          const k = Math.min(whole.length - wholeN, end - o);
          whole.set(value.subarray(o, o + k), wholeN);
          wholeN += k;
          continue;
        }
        // Chunks need not end on a record boundary: a split record waits in `part`.
        if (partN > 0) {
          const k = Math.min(RECORD - partN, end - o);
          part.set(value.subarray(o, o + k), partN);
          partN += k;
          o += k;
          if (partN === RECORD) {
            if (got < want) put(part, 0);
            partN = 0;
          }
        }
        for (let left = Math.min(Math.floor((end - o) / RECORD), want - got); left > 0; left--, o += RECORD) put(value, o);
        if (got < want && o < end) {
          part.set(value.subarray(o, end));
          partN = end - o;
        }
        if (performance.now() - last >= FLUSH_MS) flush();
      }
      if (whole) {
        if (wholeN < whole.length) throw new Error(`${name}: file is cut short`);
        const f = parseSwm(whole.buffer, name, meta, want);
        this.figures.set(name, f);
        return f;
      }
      if (!fig || got < want) throw new Error(`${name}: file is cut short`);
      flush();
      fig.done = true;
      return fig;
    } catch (err) {
      void reader.cancel().catch(() => {});
      if (fig && this.figures.get(name) === fig) this.figures.delete(name);
      throw err;
    }
  }

  ensure(names: string[]): Promise<Figure[]> {
    return Promise.all(names.map((n) => this.load(n)));
  }
}
