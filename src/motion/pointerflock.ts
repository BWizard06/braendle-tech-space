// Custom cursor: one grain at the pointer tip plus a trail of grains that follow it, idle around
// it, and orbit the text of a hovered interactive element as a comet. The cursor's `data-state`
// switches its look (hand over pressables, arrows over rotatable figures, native over text
// fields). Mouse only, and disabled with reduced motion.
import { gsap } from 'gsap';

const N = 9;
const GAP = 12; // px between comet grains
/** Pressable elements: the cursor becomes a hand. */
const PRESS = 'a[href], button:not([data-wave]), [role="tab"], summary';
const HOT = 'a, button, [data-tool], .station, .beat, label.field';
const NOT = '.rail__a, [data-wave], .gate__go';
/** Elements with a visible box: the comet orbits the box instead of the text. */
const BOXED = '.btn, .snd, label.field, .plate';

export function startPointerFlock() {
  const root = document.querySelector<HTMLElement>('[data-pflock]');
  if (!root || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const html = document.documentElement;
  const cursor = root.querySelector<HTMLElement>('[data-cursor]');
  const grains = [...root.querySelectorAll<HTMLElement>('i')].slice(0, N);
  const x = grains.map(() => -100), y = grains.map(() => -100);
  const ptr = { x: -100, y: -100, on: false, moved: 0, down: false };
  let hot: Element | null = null;
  let over: Element | null = null;
  let s = 0; // comet head position along the path around `hot`, in px
  let shown = 0;
  let lock = 0; // 0: grains ease towards the path, 1: snapped onto it
  let started = false;

  const state = () => {
    if (!cursor) return;
    const t = over as HTMLElement | null;
    const st = !ptr.on ? 'away'
      : t?.closest('input, textarea, select') ? 'text'
      : t?.closest(PRESS) ? 'press'
      : t?.closest('[data-slot]') && html.classList.contains('gl-on') ? (t.closest('.is-held') ? 'held' : 'turn')
      : '';
    if (cursor.dataset.state !== st) cursor.dataset.state = st;
  };
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.on = true; ptr.moved = performance.now();
    // Moved in the event handler, not the ticker, so it never lags a frame behind.
    if (cursor) cursor.style.transform = `translate3d(${ptr.x}px, ${ptr.y}px, 0)`;
    if (!started) {
      started = true;
      for (let k = 0; k < grains.length; k++) { x[k] = ptr.x; y[k] = ptr.y; }
      if (cursor) html.classList.add('cur');
    }
    state();
  }, { passive: true });
  addEventListener('pointerdown', () => { ptr.down = true; requestAnimationFrame(state); }, { passive: true });
  addEventListener('pointerup', () => { ptr.down = false; requestAnimationFrame(state); }, { passive: true });
  html.addEventListener('pointerleave', () => { ptr.on = false; state(); });
  html.addEventListener('pointerenter', () => { ptr.on = true; state(); });
  addEventListener('pointerover', (e) => {
    over = e.target as Element;
    const t = over.closest?.(HOT) ?? null;
    const next = t && !t.matches(NOT) && !t.closest('.gate') ? t : null;
    if (next !== hot) {
      hot = next;
      lock = 0;
      if (hot) s = nearest(pathOf(boxOf(hot)), ptr.x, ptr.y);
    }
    state();
  }, { passive: true });
  // Astro view transitions replace <html> attributes on navigation; restore the class.
  document.addEventListener('astro:after-swap', () => { if (started && cursor) html.classList.add('cur'); hot = null; over = null; });

  gsap.ticker.add((time, deltaMs) => {
    if (document.hidden || !started) return;
    const dt = Math.min(0.1, deltaMs / 1000);
    if (hot && !hot.isConnected) { hot = null; state(); }
    const typing = document.activeElement?.matches('input, textarea') && performance.now() - ptr.moved > 1200;
    const want = !ptr.on || typing ? 0 : hot ? 1 : performance.now() - ptr.moved > 5000 ? 0.35 : 0.85;
    shown += (want - shown) * (1 - Math.exp(-dt * 4));
    const edge = hot ? pathOf(boxOf(hot)) : null;
    if (edge) {
      // Roughly constant lap time regardless of path length, within speed limits.
      const speed = Math.min(260, Math.max(95, edge.length / 3.4));
      s = (s + speed * dt) % edge.length;
    }
    const gap = edge ? Math.min(GAP, (edge.length * 0.5) / grains.length) : 0;
    // Easing alone cuts corners across the text, so blend towards snapping onto the path.
    lock = edge ? Math.min(1, lock + dt * 2.4) : 0;
    const on = lock * lock * (3 - 2 * lock);
    for (let k = 0; k < grains.length; k++) {
      let tx: number, ty: number, rate: number;
      if (edge) {
        const p = edge.at(s - k * gap);
        tx = p.x; ty = p.y; rate = 9;
      } else {
        // Each grain follows the previous one and circles it, wider the longer the pointer rests.
        const rest = Math.min(1, (performance.now() - ptr.moved) / 900);
        const a = time * (0.8 + k * 0.13) + k * 2.1;
        const rad = (9 + k * 2.6) * (0.4 + 0.6 * rest);
        const lx = k === 0 ? ptr.x : x[k - 1]!, ly = k === 0 ? ptr.y : y[k - 1]!;
        tx = lx + Math.cos(a) * rad; ty = ly + Math.sin(a) * rad * 0.7;
        rate = k === 0 ? 11 : 13 - k * 0.7;
      }
      x[k] += (tx - x[k]!) * (1 - Math.exp(-dt * rate));
      y[k] += (ty - y[k]!) * (1 - Math.exp(-dt * rate));
      if (edge) { x[k] += (tx - x[k]!) * on; y[k] += (ty - y[k]!) * on; }
      const g = grains[k]!;
      g.style.transform = `translate3d(${x[k]!.toFixed(1)}px, ${y[k]!.toFixed(1)}px, 0) scale(${(ptr.down ? 0.7 : 1) * (1 - k * 0.07)})`;
      g.style.opacity = (shown * (1 - k * 0.085)).toFixed(3);
    }
  });
}

type Box = { left: number; top: number; width: number; height: number };

/** Bounding box of the element's text rather than its full box (a short name in a wide column
 *  would otherwise send the comet far out), clipped to the element. */
function boxOf(el: Element): Box {
  const full = el.getBoundingClientRect();
  if (el.matches(BOXED)) return full;
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    for (const q of range.getClientRects()) {
      if (q.width < 1 || q.height < 1) continue;
      l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
    }
  }
  if (r <= l || b <= t) return full;
  l = Math.max(l, full.left); t = Math.max(t, full.top); r = Math.min(r, full.right); b = Math.min(b, full.bottom);
  return { left: l, top: t, width: Math.max(8, r - l), height: Math.max(8, b - t) };
}

/** Rounded rectangle just outside the box: its length and a point at distance `d` along it. */
function pathOf(r: Box) {
  const pad = 11;
  const w = r.width + pad * 2, h = r.height + pad * 2;
  const c = Math.min(13, w / 2, h / 2); // corner radius
  const sw = w - 2 * c, sh = h - 2 * c, arc = (Math.PI / 2) * c;
  const length = 2 * (sw + sh) + 4 * arc;
  const x0 = r.left - pad, y0 = r.top - pad;
  const at = (d: number) => {
    let t = ((d % length) + length) % length;
    // starts on the top edge, clockwise
    if (t < sw) return { x: x0 + c + t, y: y0 };
    t -= sw;
    if (t < arc) { const a = -Math.PI / 2 + t / c; return { x: x0 + w - c + Math.cos(a) * c, y: y0 + c + Math.sin(a) * c }; }
    t -= arc;
    if (t < sh) return { x: x0 + w, y: y0 + c + t };
    t -= sh;
    if (t < arc) { const a = t / c; return { x: x0 + w - c + Math.cos(a) * c, y: y0 + h - c + Math.sin(a) * c }; }
    t -= arc;
    if (t < sw) return { x: x0 + w - c - t, y: y0 + h };
    t -= sw;
    if (t < arc) { const a = Math.PI / 2 + t / c; return { x: x0 + c + Math.cos(a) * c, y: y0 + h - c + Math.sin(a) * c }; }
    t -= arc;
    if (t < sh) return { x: x0, y: y0 + h - c - t };
    t -= sh;
    const a = Math.PI + t / c;
    return { x: x0 + c + Math.cos(a) * c, y: y0 + c + Math.sin(a) * c };
  };
  return { length, at };
}

/** Approximate path distance nearest to a point, so the comet starts where the pointer entered. */
function nearest(edge: ReturnType<typeof pathOf>, px: number, py: number) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < 48; i++) {
    const d = (i / 48) * edge.length;
    const p = edge.at(d);
    const dd = (p.x - px) ** 2 + (p.y - py) ** 2;
    if (dd < bd) { bd = dd; best = d; }
  }
  return best;
}
