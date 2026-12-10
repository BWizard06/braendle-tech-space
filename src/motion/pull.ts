// Scroll-driven black-hole pull for the last chapter. Its text is copied into a layer of single
// letters laid over the original (which is hidden), and field lines and button borders are split
// into short pieces. Every position is a pure function of `k` (0..1, from scroll), so scrolling
// back reverses it exactly.

type Bit = {
  el: HTMLElement;
  /** Centre at the start of the pull, in viewport pixels. */
  x: number; y: number;
  delay: number; span: number; turn: number; spin: number;
  hot: boolean; last: string;
};

const c01 = (x: number) => Math.min(1, Math.max(0, x));
const SKIP = '.form__trap, [hidden], [aria-hidden="true"]';
const PIECE = 18; // px length of one border piece

export type Pull = { readonly root: HTMLElement; set(k: number, hx: number, hy: number, y0: number): void; clear(): void };

export function createPull(root: HTMLElement): Pull {
  let layer: HTMLElement | null = null;
  let bits: Bit[] = [];

  function letter(ch: string, left: number, top: number, h: number, cs: CSSStyleDeclaration, alpha: number) {
    const el = document.createElement('span');
    el.textContent = cs.textTransform === 'uppercase' ? ch.toUpperCase() : ch;
    el.style.cssText =
      `left:${left}px;top:${top}px;height:${h}px;line-height:${h}px;` +
      `font-family:${cs.fontFamily};font-size:${cs.fontSize};font-weight:${cs.fontWeight};font-style:${cs.fontStyle};` +
      `letter-spacing:${cs.letterSpacing};color:${cs.color};--o:${alpha.toFixed(3)};`;
    return el;
  }

  function piece(left: number, top: number, w: number, h: number, colour: string) {
    const el = document.createElement('i');
    el.style.cssText = `left:${left}px;top:${top}px;width:${w}px;height:${h}px;background:${colour};`;
    return el;
  }

  /** Splits a straight border into pieces, snapped to whole pixels so they meet without seams. */
  function edge(out: HTMLElement[], left: number, top: number, w: number, h: number, colour: string) {
    left = Math.round(left); top = Math.round(top);
    const flat = w >= h;
    const along = Math.round(flat ? w : h), thick = Math.max(1, Math.round(flat ? h : w));
    const n = Math.max(1, Math.round(along / PIECE));
    for (let i = 0; i < n; i++) {
      const a = Math.round((along / n) * i), len = Math.round((along / n) * (i + 1)) - a;
      out.push(flat ? piece(left + a, top, len, thick, colour) : piece(left, top + a, thick, len, colour));
    }
  }

  function alphaOf(el: Element) {
    let a = 1;
    for (let e: Element | null = el; e && e !== root.parentElement; e = e.parentElement) a *= Number(getComputedStyle(e).opacity);
    return a;
  }

  /** Field values have no text nodes to measure, so the value is laid out in a hidden copy of
   *  the field. Letters scrolled out of view are skipped. */
  function fieldLetters(out: HTMLElement[], f: HTMLInputElement | HTMLTextAreaElement, scratch: HTMLElement, off: number) {
    if (!f.value.trim()) return;
    const r = f.getBoundingClientRect();
    const cs = getComputedStyle(f);
    const area = f.tagName === 'TEXTAREA';
    const box = document.createElement('div');
    box.style.cssText =
      `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;box-sizing:border-box;visibility:hidden;` +
      `padding:${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft};border:${cs.borderTopWidth} solid transparent;font:${cs.font};letter-spacing:${cs.letterSpacing};` +
      `line-height:${cs.lineHeight};white-space:${area ? 'pre-wrap' : 'pre'};overflow-wrap:${area ? 'break-word' : 'normal'};`;
    const spans: HTMLSpanElement[] = [];
    for (const ch of f.value) {
      const s = document.createElement('span');
      s.textContent = ch;
      box.appendChild(s);
      if (ch.trim()) spans.push(s);
    }
    scratch.appendChild(box);
    const dy = area ? f.scrollTop : 0;
    for (const s of spans) {
      const b = s.getBoundingClientRect();
      const top = b.top - dy;
      if (top < r.top - 1 || top + b.height > r.bottom + 1 || b.right > r.right + 1) continue;
      out.push(letter(s.textContent!, b.left, top + off, b.height, cs, 1));
    }
    box.remove();
  }

  /** `off`: scroll distance past the start of the pull; positions are stored as at the start. */
  function build(hx: number, hy: number, off: number) {
    layer = document.createElement('div');
    layer.className = 'pull';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
    const els: HTMLElement[] = [];

    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
      const parent = n.parentElement;
      if (!parent || parent.closest(SKIP) || !n.data.trim()) continue;
      const cs = getComputedStyle(parent);
      if (cs.visibility === 'hidden') continue;
      const alpha = alphaOf(parent);
      if (alpha < 0.02) continue;
      let i = 0;
      for (const ch of n.data) {
        if (ch.trim()) {
          range.setStart(n, i); range.setEnd(n, i + ch.length);
          const r = [...range.getClientRects()].find((q) => q.width > 0);
          if (r) els.push(letter(ch, r.left, r.top + off, r.height, cs, alpha));
        }
        i += ch.length;
      }
    }

    for (const f of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
      if (f.closest(SKIP) || f.type === 'hidden') continue;
      const r = f.getBoundingClientRect();
      const cs = getComputedStyle(f);
      const w = parseFloat(cs.borderBottomWidth);
      if (w > 0) edge(els, r.left, r.bottom - w + off, r.width, w, cs.borderBottomColor);
      fieldLetters(els, f, layer, off);
    }
    for (const b of root.querySelectorAll<HTMLElement>('.btn')) {
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      const w = parseFloat(cs.borderTopWidth), c = cs.borderTopColor;
      if (!(w > 0)) continue;
      edge(els, r.left, r.top + off, r.width, w, c);
      edge(els, r.left, r.bottom - w + off, r.width, w, c);
      edge(els, r.left, r.top + w + off, w, r.height - 2 * w, c);
      edge(els, r.right - w, r.top + w + off, w, r.height - 2 * w, c);
    }

    // Nearest bits go first, with some jitter so it does not read as a uniform wave.
    let far = 1;
    const at = els.map((el) => {
      const x = parseFloat(el.style.left) + parseFloat(el.style.width || '0') / 2;
      const y = parseFloat(el.style.top) + parseFloat(el.style.height) / 2;
      far = Math.max(far, Math.hypot(x - hx, y - hy));
      return { x, y };
    });
    bits = els.map((el, k) => {
      const { x, y } = at[k]!;
      const near = Math.hypot(x - hx, y - hy) / far;
      return {
        el, x, y,
        delay: near * 0.4 + Math.random() * 0.12,
        span: 0.26 + Math.random() * 0.1,
        turn: 1.2 + Math.random() * 1.1, // same direction as the disc rotation
        spin: (Math.random() - 0.5) * 5,
        hot: false, last: '',
      };
    });
    layer.append(...els);
    // Letter widths are only known after they are in the DOM.
    for (const b of bits) if (b.el.tagName === 'SPAN') b.x = parseFloat(b.el.style.left) + b.el.offsetWidth / 2;
    root.toggleAttribute('data-pulled', true);
  }

  function clear() {
    layer?.remove();
    layer = null; bits = [];
    root.removeAttribute('data-pulled');
    root.style.removeProperty('--pull');
  }

  /** `y0`: scroll position where the pull begins. During the first 10 % of `k` the bits still
   *  scroll with the page, so nothing jumps when the original is restored. */
  function set(k: number, hx: number, hy: number, y0: number) {
    if (k <= 0) { if (layer) clear(); return; }
    const shift = (y0 - scrollY) * (1 - c01(k / 0.1));
    if (!layer) build(hx, hy - shift, scrollY - y0);
    root.style.setProperty('--pull', k.toFixed(3));
    for (const b of bits) {
      const p = c01((k - b.delay) / b.span);
      let css: string, alpha = '1';
      if (p <= 0) css = `translate(0px,${shift.toFixed(1)}px)`;
      else {
        // Accelerating spiral, flattened vertically into the disc plane, with a mid-flight stretch.
        const e = p * p * (3 - 2 * p);
        const fall = e * e;
        const bx = b.x, by = b.y + shift;
        const r = Math.hypot(bx - hx, by - hy);
        const a = Math.atan2(by - hy, bx - hx) + b.turn * fall * (0.4 + 0.6 * e);
        const rad = r * (1 - fall);
        const x = hx + Math.cos(a) * rad - b.x;
        const y = hy + Math.sin(a) * rad * (1 - 0.45 * fall) - b.y;
        const s = 1 - 0.86 * fall;
        const st = Math.sin(Math.PI * e) * 0.9 * e;
        css = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${a.toFixed(3)}rad) scale(${(s * (1 + st)).toFixed(3)},${(s * (1 - st * 0.45)).toFixed(3)}) rotate(${(b.spin * fall - a).toFixed(3)}rad)`;
        alpha = (p < 0.78 ? 1 : 1 - (p - 0.78) / 0.22).toFixed(3);
        const hot = e > 0.3;
        if (hot !== b.hot) { b.hot = hot; b.el.classList.toggle('is-hot', hot); }
      }
      const key = css + alpha;
      if (key === b.last) continue;
      b.last = key;
      b.el.style.transform = css;
      b.el.style.setProperty('--a', alpha);
    }
  }

  return { root, set, clear };
}
