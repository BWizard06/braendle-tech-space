// Contact form send animation: a copy of the typed text is laid over the fields and each letter
// spirals into the black hole, nearest letters first. The real fields are reset underneath.
import { gsap } from 'gsap';

type Letter = { el: HTMLElement; x: number; y: number; a0: number; r0: number; turn: number; delay: number; dur: number };
const MAX = 520; // letters beyond this just fade

/** Call BEFORE the form is reset: it copies the text. Returns the function that lets the letters fly. */
export function drawIn(form: HTMLFormElement, hole: { x: number; y: number; r: number }): () => void {
  const layer = document.createElement('div');
  layer.className = 'inhale';
  layer.setAttribute('aria-hidden', 'true');
  const letters: Letter[] = [];
  const fields = [...form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[name="name"], input[name="email"], textarea[name="message"]')];
  for (const f of fields) {
    if (!f.value.trim()) continue;
    const r = f.getBoundingClientRect();
    const cs = getComputedStyle(f);
    const box = document.createElement('div');
    const area = f.tagName === 'TEXTAREA';
    box.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;box-sizing:border-box;` +
      `padding:${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft};border:${cs.borderTopWidth} solid transparent;` +
      `font:${cs.font};letter-spacing:${cs.letterSpacing};line-height:${cs.lineHeight};color:${cs.color};text-align:${cs.textAlign};` +
      `white-space:${area ? 'pre-wrap' : 'pre'};overflow-wrap:${area ? 'break-word' : 'normal'};`;
    // Wrap words in nowrap spans so line breaks match the field, while letters stay separate.
    for (const part of f.value.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { box.appendChild(document.createTextNode(part)); continue; }
      const word = document.createElement('span');
      word.style.cssText = 'display:inline-block;white-space:nowrap;';
      for (const ch of part) {
        const s = document.createElement('span');
        s.textContent = ch;
        s.style.cssText = 'display:inline-block;will-change:transform,opacity;';
        word.appendChild(s);
        letters.push({ el: s, x: 0, y: 0, a0: 0, r0: 0, turn: 0, delay: 0, dur: 0 });
      }
      box.appendChild(word);
    }
    box.dataset.top = String(r.top); box.dataset.bottom = String(r.bottom);
    layer.appendChild(box);
  }
  document.body.appendChild(layer);
  // Measure each letter; letters scrolled out of their field's box are hidden instead of animated.
  let far = 1;
  const live: Letter[] = [];
  for (const l of letters) {
    const b = l.el.getBoundingClientRect();
    const box = l.el.closest<HTMLElement>('div[data-top]')!;
    if (b.top < Number(box.dataset.top) - 2 || b.bottom > Number(box.dataset.bottom) + 2 || live.length >= MAX) { l.el.style.opacity = '0'; continue; }
    l.x = b.left + b.width / 2; l.y = b.top + b.height / 2;
    const dx = l.x - hole.x, dy = l.y - hole.y;
    l.r0 = Math.hypot(dx, dy); l.a0 = Math.atan2(dy, dx);
    far = Math.max(far, l.r0);
    live.push(l);
  }
  for (const l of live) {
    const near = l.r0 / far; // 0 = at the hole, 1 = farthest letter
    l.delay = near * 0.55 + Math.random() * 0.35;
    l.dur = 1.15 + near * 0.5 + Math.random() * 0.3;
    l.turn = 1.5 + Math.random() * 0.9; // spiral angle travelled on the way in (rad)
  }

  return () => {
    if (!live.length) return void layer.remove();
    const clock = { t: 0 };
    const total = Math.max(...live.map((l) => l.delay + l.dur));
    gsap.to(clock, {
      t: total, duration: total, ease: 'none',
      onUpdate() {
        for (const l of live) {
          const k = Math.min(1, Math.max(0, (clock.t - l.delay) / l.dur));
          if (k <= 0) continue;
          // Smoothstep squared: slow start, accelerating fall.
          const e = k * k * (3 - 2 * k);
          const fall = e * e;
          const rad = l.r0 * (1 - fall);
          const a = l.a0 + l.turn * fall * (0.4 + 0.6 * e);
          const x = hole.x + Math.cos(a) * rad - l.x, y = hole.y + Math.sin(a) * rad * (1 - 0.45 * fall) - l.y;
          // Shrink with a mid-flight horizontal stretch.
          const s = 1 - 0.88 * fall;
          l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(l.turn * fall * 1.4).toFixed(3)}rad) scale(${(s * (1 + 0.5 * e * (1 - e))).toFixed(3)}, ${s.toFixed(3)})`;
          l.el.style.opacity = (k < 0.72 ? 1 : 1 - (k - 0.72) / 0.28).toFixed(3);
          if (e > 0.25 && !l.el.dataset.hot) { l.el.dataset.hot = '1'; l.el.style.color = '#ffab6b'; l.el.style.textShadow = '0 0 8px rgb(255 171 107 / 0.8)'; }
        }
      },
      onComplete: () => layer.remove(),
    });
  };
}
