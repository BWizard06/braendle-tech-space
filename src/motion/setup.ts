// Wires DOM interaction (hover, selection, clicks, keys, forms, navigation) to the particle
// swarm in companion.ts.
import { gsap } from 'gsap';
import { navigate } from 'astro:transitions/client';
import { onPage, prefersReducedMotion, scrollToTarget, setTransition, startScroll, stopScroll } from '../engine';
import { chapters } from '../data/story';
import { companion, restOf } from './companion';
import { audio, loadSound } from './audio';
import { startPointerFlock } from './pointerflock';
import { drawIn } from './inhale';

const N = chapters.length;

export function setupMotion() {
  startPointerFlock();
  // Page transitions only fade the content; the swarm canvas persists across navigation.
  const shell = () => [...document.querySelectorAll<HTMLElement>('#main, .foot')];
  setTransition({
    leave: () => gsap.to(shell(), { opacity: 0, duration: 0.32, ease: 'power2.in' }),
    enter: () => gsap.fromTo(shell(), { opacity: 0 }, { opacity: 1, duration: 0.55, ease: 'power2.out', clearProps: 'opacity' }),
  });
  document.addEventListener('astro:after-swap', () => {
    if (!prefersReducedMotion()) gsap.set(shell(), { opacity: 0 });
  });

  companion.start();

  console.info('%cHallo. Du schaust in den Code?%c\nIch auch gern. Schreib mir: %s', 'font: italic 20px Georgia, serif; color: #ffab6b', 'color: inherit', `${location.origin}/#contact`);

  // Sound: load when idle after page load; it only plays once enabled.
  const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1800));
  const showSound = () => document.querySelectorAll<HTMLElement>('[data-sound]').forEach((b) => {
    const on = audio.enabled;
    b.setAttribute('aria-pressed', String(on));
    const text = b.querySelector<HTMLElement>('[data-sound-text]');
    if (text) text.textContent = (on ? b.dataset.on : b.dataset.off) ?? '';
  });
  const whenLoaded = () => idle(() => void loadSound().then(() => { showSound(); audio.chapter(Math.max(0, companion.chapter), N); }));
  if (document.readyState === 'complete') whenLoaded(); else addEventListener('load', whenLoaded, { once: true });

  // Entry gate: shown by an inline head script (works even if this module loads late), which sets
  // `window.__entered` or fires `site:enter`. Scrolling is locked until then.
  type Entered = { sound: boolean };
  const w = window as unknown as { __entered?: Entered };
  const enter = (d: Entered) => {
    startScroll();
    void loadSound().then(() => { if (d.sound !== audio.enabled) return audio.toggle(); }).then(() => { showSound(); audio.chapter(Math.max(0, companion.chapter), N); });
  };
  if (document.documentElement.classList.contains('at-gate')) {
    stopScroll();
    void loadSound(); // preload so the first note plays on the click
    document.addEventListener('site:enter', (e) => enter((e as CustomEvent<Entered>).detail), { once: true });
  } else if (w.__entered) enter(w.__entered);

  const ptr = { x: -1, y: -1, mouse: false };
  addEventListener('pointermove', (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.mouse = e.pointerType === 'mouse'; }, { passive: true });
  /** Selectable elements per chapter (interest, tool group, project) and their select handlers. */
  let choices = new Map<HTMLElement, () => void>();
  // On chapter arrival, select the entry nearest to where the pointer will be once the chapter
  // has settled (dy compensates for the remaining scroll).
  const chooseNear = (i: number) => {
    if (!ptr.mouse || innerWidth < 900) return;
    const dy = scrollY - restOf(i);
    let best: HTMLElement | null = null, bd = Infinity;
    for (const el of choices.keys()) {
      if (Number(el.closest<HTMLElement>('.ch')?.dataset.ch) !== i) continue;
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - ptr.x, 0, ptr.x - r.right);
      const d = Math.hypot(dx, Math.max(r.top + dy - ptr.y, 0, ptr.y - (r.bottom + dy)));
      if (dx < 140 && d < bd) { bd = d; best = el; }
    }
    if (best) choices.get(best)!();
  };
  // Elements scrolling under a still pointer should not count as hover; pick what is under the
  // pointer once scrolling stops instead.
  let scrolledAt = -1e9, settle = 0;
  const passing = () => performance.now() - scrolledAt < 170;
  addEventListener('scroll', () => {
    scrolledAt = performance.now();
    clearTimeout(settle);
    settle = window.setTimeout(() => {
      if (!ptr.mouse || ptr.x < 0) return;
      let el = document.elementFromPoint(ptr.x, ptr.y) as HTMLElement | null;
      while (el && !choices.has(el)) el = el.parentElement;
      if (el) choices.get(el)!();
    }, 190);
  }, { passive: true });

  // Active chapter: highlight nav link and update the music.
  let navLinks: HTMLElement[] = [];
  const showChapter = (i: number) => {
    navLinks.forEach((a) => {
      const on = Number(a.dataset.nav) === i;
      a.classList.toggle('is-on', on);
      if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
    });
    audio.chapter(i, N);
  };
  // Keep the URL hash in sync with the current chapter so a reload returns to it. replaceState,
  // so Back still leaves the page.
  const chapterIds = () => [...document.querySelectorAll<HTMLElement>('.ch[data-ch]')].map((el) => el.id);
  let flying = 0; // timestamp until an anchor jump finishes; the hash is already set
  const nameChapter = (i: number) => {
    if (!document.querySelector('[data-home]') || performance.now() < flying) return;
    const id = i > 0 ? chapterIds()[i] : '';
    const want = id ? `#${id}` : '';
    if (location.hash === want) return;
    try { history.replaceState(history.state, '', want || location.pathname + location.search); } catch { /* browsers throttle replaceState */ }
  };
  companion.onChapter((i) => { showChapter(i); chooseNear(i); nameChapter(i); });

  // Chapter rail: grains follow the scroll position along the nav stops, each with its own easing
  // rate (RATES), so they string out while moving and cluster when at rest.
  const rail = {
    root: null as HTMLElement | null, grains: [] as HTMLElement[], xs: [] as number[], x: [] as number[],
    /** -1: follow the scroll (home). 0..6: fixed at that stop (project page). -2: hidden. */
    fixed: -1, near: [] as number[],
  };
  const RATES = [16, 8.5, 6, 4.6, 3.6, 2.9];
  const measureRail = () => {
    const root = rail.root;
    if (!root) return;
    const r = root.getBoundingClientRect();
    rail.xs = navLinks.map((a) => { const b = a.getBoundingClientRect(); return b.left + b.width / 2 - r.left; });
    if (rail.xs.length > 1) {
      root.style.setProperty('--x0', `${rail.xs[0]!.toFixed(1)}px`);
      root.style.setProperty('--xw', `${(rail.xs[rail.xs.length - 1]! - rail.xs[0]!).toFixed(1)}px`);
    }
  };
  addEventListener('resize', measureRail);
  gsap.ticker.add((time, deltaMs) => {
    const root = rail.root;
    const n = rail.xs.length;
    if (!root || n < 2 || document.hidden) return;
    const on = rail.fixed !== -2;
    if ((root.dataset.on === '1') !== on) root.dataset.on = on ? '1' : '0';
    const p = Math.min(n - 1, Math.max(0, rail.fixed >= 0 ? rail.fixed : companion.place));
    const i = Math.min(n - 2, Math.floor(p));
    const target = rail.xs[i]! + (rail.xs[i + 1]! - rail.xs[i]!) * (p - i);
    const dt = Math.min(0.1, deltaMs / 1000);
    for (let k = 0; k < rail.grains.length; k++) {
      const first = rail.x[k] === undefined;
      const x = first ? target : rail.x[k]! + (target - rail.x[k]!) * (1 - Math.exp(-dt * RATES[k]!));
      rail.x[k] = x;
      // At rest followers orbit the leader; in motion they line up behind it.
      const rest = Math.max(0, 1 - Math.abs(target - x) / 26);
      const a = time * (0.9 + k * 0.17) + k * 1.9;
      const r = k === 0 ? 0 : rest * (2.6 + k * 1.15);
      rail.grains[k]!.style.transform = `translate3d(${(x + Math.cos(a) * r).toFixed(2)}px, ${(Math.sin(a) * r * 0.62 - (1 - rest) * Math.sin(a * 2.3) * 1.2).toFixed(2)}px, 0)`;
    }
    const lit = (rail.x[0]! - rail.xs[0]!) / Math.max(1, rail.xs[n - 1]! - rail.xs[0]!);
    root.style.setProperty('--lit', on ? Math.min(1, Math.max(0, lit)).toFixed(4) : '0');
    for (let k = 0; k < n; k++) {
      const near = on ? Math.max(0, 1 - Math.abs(p - k) * 1.5) : 0;
      if (Math.abs(near - (rail.near[k] ?? -1)) < 0.02) continue;
      rail.near[k] = near;
      navLinks[k]?.style.setProperty('--near', near.toFixed(2));
    }
  });
  // Keyboard: 1..7 jump to chapters, S fires a shooting star.
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === 's' || e.key === 'S') return void companion.shoot();
    const k = Number(e.key);
    if (Number.isInteger(k) && k >= 1 && k <= navLinks.length) navLinks[k - 1]!.click();
  });

  // Per-chapter timed effects, started on arrival and killed on leave.
  const calls: gsap.core.Tween[][] = chapters.map(() => []);
  const later = (ch: number, delay: number, fn: () => void) => { calls[ch]!.push(gsap.delayedCall(delay, fn)); };
  const again = (ch: number, min: number, max: number, fn: () => void) => {
    const loop = () => { fn(); later(ch, min + Math.random() * (max - min), loop); };
    later(ch, min + Math.random() * (max - min), loop);
  };
  companion.onHere((i, on) => {
    calls[i]!.splice(0).forEach((c) => c.kill());
    const el = document.querySelector<HTMLElement>(`.ch[data-ch="${i}"]`);
    if (!el) return;
    if (i === 1 && on) {
      [0.3, 0.6, 0.9].forEach((d) => later(1, d, () => companion.flash(1.0, 0.9)));
      again(1, 3.5, 6.5, () => companion.flash(1.3, 0.7));
      later(1, 1.6, () => companion.think(1.5, 0.55));
      again(1, 2.4, 4.6, () => companion.think(1.3 + Math.random() * 0.7, 0.4 + Math.random() * 0.2));
    }
    if (i === 3 && on) again(3, 2.6, 5, () => companion.flash(1.2, 0.8));
    if (i === 5) {
      // Light the stations one after another, oldest first.
      const stations = [...el.querySelectorAll<HTMLElement>('[data-station]')];
      const marks = [...document.querySelectorAll<HTMLElement>('[data-mark]')];
      stations.forEach((s) => s.classList.remove('is-lit'));
      marks.forEach((m) => m.classList.remove('is-lit'));
      companion.trailLit(0);
      if (on) stations.forEach((s, k) => later(5, 0.55 + k * 0.34, () => {
        s.classList.add('is-lit');
        marks.find((m) => m.dataset.mark === s.dataset.station)?.classList.add('is-lit');
        companion.trailLit(k + 1);
        companion.ringAt(Number(s.dataset.station), 0.5);
        audio.hover('figure', innerWidth * 0.3);
      }));
    }
  });

  // Click on empty space sends a ring through the swarm; every click plays a note.
  addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('a, button, input, textarea, select, label')) return void audio.click(e.clientX);
    companion.ring(1);
    audio.click(e.clientX);
  }, { passive: true });
  let lastHover: Element | null = null;
  addEventListener('pointerover', (e) => {
    const t = (e.target as HTMLElement).closest('a, button, [data-tool]');
    if (t === lastHover) return;
    lastHover = t;
    if (t) audio.hover(t.matches('[data-proj]') ? 'project' : t.matches('[data-fig], [data-tool], [data-wave]') ? 'figure' : 'link', e.clientX);
  }, { passive: true });

  onPage(() => {
    const cleanups: (() => void)[] = [];
    const on = <K extends keyof HTMLElementEventMap>(el: Element | Window | Document, type: K | string, fn: (e: Event) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, opts);
      cleanups.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };
    const rm = prefersReducedMotion();
    const home = document.querySelector('[data-home]') !== null;
    navLinks = [...document.querySelectorAll<HTMLElement>('.rail__a[data-nav]')];
    rail.root = document.querySelector<HTMLElement>('[data-rail]');
    rail.grains = [...document.querySelectorAll<HTMLElement>('[data-rail-grain]')];
    rail.near = [];
    // Project pages pin the rail to the projects stop (4); other pages hide it.
    const onCase = document.querySelector('.case') !== null;
    rail.fixed = home ? -1 : onCase ? 4 : -2;
    measureRail();
    void document.fonts.ready.then(measureRail);
    showChapter(home ? Math.max(0, Math.round(companion.place)) : onCase ? 4 : -1);
    showSound();
    choices = new Map();

    // Drag to rotate a figure; it springs back on release. `canTurn()` excludes project images.
    if (!rm) document.querySelectorAll<HTMLElement>('[data-slot]').forEach((slot) => {
      let id = -1, lx = 0, ly = 0;
      on(slot, 'pointerdown', (e) => {
        const p = e as PointerEvent;
        if (p.button !== 0 || (p.target as HTMLElement).closest('a') || !companion.canTurn()) return;
        id = p.pointerId; lx = p.clientX; ly = p.clientY;
        slot.setPointerCapture(id);
        slot.classList.add('is-held');
        companion.hold(true);
      });
      on(slot, 'pointermove', (e) => {
        const p = e as PointerEvent;
        if (p.pointerId !== id) return;
        companion.turnBy((p.clientX - lx) * 0.0065, (p.clientY - ly) * 0.005);
        lx = p.clientX; ly = p.clientY;
      });
      const drop = (e: Event) => {
        if ((e as PointerEvent).pointerId !== id) return;
        id = -1;
        slot.classList.remove('is-held');
        companion.hold(false);
      };
      on(slot, 'pointerup', drop);
      on(slot, 'pointercancel', drop);
    });

    // Time-of-day greeting (also set by an inline head script before first paint).
    const greet = document.querySelector<HTMLElement>('[data-greet]');
    if (greet) {
      const h = new Date().getHours();
      const text = h >= 5 && h < 11 ? greet.dataset.morning : h >= 18 || h < 5 ? greet.dataset.evening : '';
      if (text && greet.textContent !== text) greet.textContent = text;
    }

    document.querySelectorAll<HTMLElement>('[data-sound]').forEach((b) => on(b, 'click', () => void audio.toggle().then(showSound)));

    // Same-page anchor links: animated scroll to the target (chapters to their rest position);
    // a link to the current page without a target scrolls to the top.
    on(document, 'click', (e) => {
      const m = e as MouseEvent;
      // Do not check `defaultPrevented`: Astro's router has already claimed anchor links by then.
      if (m.metaKey || m.ctrlKey || m.shiftKey || m.altKey || m.button !== 0) return;
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
      if (!a || a.target === '_blank' || a.origin !== location.origin || a.pathname !== location.pathname || a.search !== location.search) return;
      const id = decodeURIComponent(a.hash.slice(1));
      const target = id ? document.getElementById(id) : null;
      if (!target && id && id !== 'top') return;
      // Stop Astro's router: it would push a history entry per jump, so Back would step through
      // chapters instead of leaving the page.
      e.preventDefault();
      e.stopPropagation();
      companion.remeasure();
      const ch = target?.dataset.ch;
      const y = !target ? 0 : ch !== undefined ? restOf(Number(ch)) : target.getBoundingClientRect().top + scrollY;
      const dist = Math.abs(y - scrollY) / innerHeight;
      const duration = Math.min(3, 1 + dist * 0.3);
      scrollToTarget(y, { duration });
      flying = performance.now() + duration * 1000 + 200;
      // Preserve history.state: Astro's router ignores entries without it, which broke Back from
      // a project page (URL changed, page did not).
      history.replaceState(history.state, '', target && ch !== '0' ? `#${id}` : location.pathname + location.search);
      const focusEl = target?.querySelector<HTMLElement>('h1, h2') ?? target;
      if (focusEl) { focusEl.tabIndex = -1; setTimeout(() => focusEl.focus({ preventScroll: true }), 500); }
    }, { capture: true });
    // Jump to the hash on load, but not on back/forward, where scroll is already restored.
    if (location.hash && document.documentElement.dataset.arrive !== 'traverse') {
      const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (target) requestAnimationFrame(() => {
        companion.remeasure();
        const ch = target.dataset.ch;
        scrollToTarget(ch !== undefined ? restOf(Number(ch)) : target.getBoundingClientRect().top + scrollY, { immediate: true });
      });
    }

    // Wave on hover, throttled to once per 9 s; always on click.
    let nodded = 0;
    document.querySelectorAll<HTMLElement>('[data-wave]').forEach((b) => {
      on(b, 'pointerenter', () => { if (performance.now() - nodded > 9000) { nodded = performance.now(); companion.wave(); } });
      on(b, 'click', () => { nodded = performance.now(); companion.wave(); });
    });

    // Inline text that temporarily morphs the swarm into a figure.
    document.querySelectorAll<HTMLElement>('[data-hover-fig]').forEach((el) => {
      const fig = el.dataset.hoverFig!;
      let held = false;
      const show = (v: boolean) => { companion.hover(v ? fig : null); el.classList.toggle('is-on', v); };
      on(el, 'pointerenter', (e) => { if ((e as PointerEvent).pointerType === 'mouse') show(true); });
      on(el, 'pointerleave', (e) => { if ((e as PointerEvent).pointerType === 'mouse' && !held) show(false); });
      on(el, 'focus', () => show(true));
      on(el, 'blur', () => { held = false; show(false); });
      if (el.tagName === 'BUTTON') on(el, 'click', () => { held = !held; show(held); });
    });

    // Horizontal swipe rows on mobile (interests, projects): the centred item is selected.
    const swipes = new Map<HTMLElement, HTMLElement>(); // item -> scroller
    const dotsOf = (sc: HTMLElement) => [...(sc.nextElementSibling?.matches('.swipe__dots') ? sc.nextElementSibling.children : [])];
    document.querySelectorAll<HTMLElement>('[data-swipe]').forEach((sc) => {
      const items = [...sc.querySelectorAll<HTMLElement>('[data-int], [data-proj]')];
      items.forEach((it) => swipes.set(it, sc));
      let raf = 0;
      on(sc, 'scroll', () => {
        if (raf || sc.scrollWidth <= sc.clientWidth + 8) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          const mid = sc.getBoundingClientRect().left + sc.clientWidth / 2;
          let best = 0, bd = Infinity;
          items.forEach((it, k) => { const r = it.getBoundingClientRect(); const d = Math.abs(r.left + r.width / 2 - mid); if (d < bd) { bd = d; best = k; } });
          if (!items[best]!.classList.contains('is-on')) choices.get(items[best]!)?.();
        });
      }, { passive: true });
    });
    /** True if the row currently scrolls horizontally. Checks overflow-x too, since on desktop
     *  the list can be a few px wider than its box without being a swipe row. */
    const swiped = (it: HTMLElement) => {
      const sc = swipes.get(it);
      return !!sc && /auto|scroll/.test(getComputedStyle(sc).overflowX) && sc.scrollWidth > sc.clientWidth + 8;
    };
    /** Centres a card in its row by scrolling the row only (not the page). */
    const centre = (it: HTMLElement, smooth = false) => {
      const sc = swipes.get(it);
      if (!sc) return;
      const r = it.getBoundingClientRect(), b = sc.getBoundingClientRect();
      sc.scrollTo({ left: sc.scrollLeft + r.left - b.left - (b.width - r.width) / 2, behavior: smooth && !rm ? 'smooth' : 'auto' });
    };
    const mark = (list: HTMLElement[], k: number) => {
      list.forEach((el, j) => el.classList.toggle('is-on', j === k));
      const sc = swipes.get(list[k]!);
      if (sc) dotsOf(sc).forEach((d, j) => d.classList.toggle('is-on', j === k));
    };
    /** A tap on an off-centre card centres it instead of activating it. */
    const tapBrings = (it: HTMLElement, e: Event) => {
      if (!swiped(it) || it.classList.contains('is-on')) return false;
      e.preventDefault();
      centre(it, true);
      return true;
    };

    // Interests
    const ints = [...document.querySelectorAll<HTMLElement>('[data-int]')];
    const pickInt = (k: number) => { mark(ints, k); companion.select(2, ints[k]!.dataset.fig ?? null); };
    ints.forEach((el, k) => {
      choices.set(el, () => pickInt(k));
      on(el, 'pointerenter', (e) => { if ((e as PointerEvent).pointerType === 'mouse' && !passing()) pickInt(k); });
      on(el, 'focus', () => { if (!swiped(el)) pickInt(k); });
      on(el, 'click', (e) => { if (!tapBrings(el, e)) pickInt(k); });
    });

    // Tab pickers (tool groups), with ARIA tab keyboard navigation.
    document.querySelectorAll<HTMLElement>('[data-picker]').forEach((root) => {
      const ch = Number(root.closest<HTMLElement>('.ch')?.dataset.ch ?? -1);
      const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')];
      const panels = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls') ?? ''));
      const pick = (k: number, focus = false) => {
        tabs.forEach((tab, j) => {
          tab.setAttribute('aria-selected', String(j === k));
          tab.tabIndex = j === k ? 0 : -1;
          panels[j]?.classList.toggle('is-on', j === k);
        });
        companion.select(ch, tabs[k]!.dataset.fig ?? null);
        if (focus) tabs[k]!.focus();
      };
      tabs.forEach((tab, k) => {
        choices.set(tab, () => pick(k));
        on(tab, 'click', () => pick(k));
        on(tab, 'focus', () => pick(k));
        on(tab, 'pointerenter', (e) => { if ((e as PointerEvent).pointerType === 'mouse' && !passing()) pick(k); });
        on(tab, 'keydown', (e) => {
          const key = (e as KeyboardEvent).key;
          const d = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 0;
          if (key === 'Home') { e.preventDefault(); pick(0, true); }
          else if (key === 'End') { e.preventDefault(); pick(tabs.length - 1, true); }
          else if (d) { e.preventDefault(); pick((k + d + tabs.length) % tabs.length, true); }
        });
      });
    });

    document.querySelectorAll<HTMLElement>('[data-tool]').forEach((el) => on(el, 'pointerenter', () => companion.flash(0.7, 1)));
    document.querySelectorAll<HTMLElement>('[data-beat]').forEach((el) => on(el, 'pointerenter', () => companion.flash(0.9, 1)));
    document.querySelectorAll<HTMLElement>('[data-station]').forEach((el) => {
      // Hovering either the station row or its mark on the figure highlights both.
      const id = Number(el.dataset.station);
      const mark = document.querySelector<HTMLElement>(`[data-mark="${el.dataset.station}"]`);
      const hot = (v: boolean, ring = false) => {
        mark?.classList.toggle('is-hot', v);
        el.classList.toggle('is-hot', v);
        companion.station(v ? id : -1, v ? el : null);
        if (v && ring) companion.ringAt(id, 0.7);
      };
      on(el, 'pointerenter', () => hot(true, true));
      on(el, 'pointerleave', () => hot(false));
      if (mark) {
        on(mark, 'pointerenter', () => { hot(true, true); audio.hover('figure', (mark.getBoundingClientRect().left)); });
        on(mark, 'pointerleave', () => hot(false));
      }
    });

    // Projects
    const rows = [...document.querySelectorAll<HTMLAnchorElement>('[data-proj]')];
    const selectRow = (k: number) => {
      mark(rows, k);
      companion.select(4, rows[k]!.dataset.fig ?? null);
    };
    // Reselect the last opened project when returning to the home page.
    try {
      const last = sessionStorage.getItem('proj');
      const k = rows.findIndex((r) => r.pathname === last);
      if (k > 0) { selectRow(k); if (swiped(rows[k]!)) centre(rows[k]!); }
    } catch { /* storage is off */ }
    let leaving = false;
    let touched = -1; // row index a touch started on if it was not yet selected, else -1
    rows.forEach((row, k) => {
      choices.set(row, () => selectRow(k));
      on(row, 'pointerdown', (e) => { touched = (e as PointerEvent).pointerType !== 'mouse' && !row.classList.contains('is-on') ? k : -1; });
      on(row, 'pointerenter', (e) => { if ((e as PointerEvent).pointerType === 'mouse' && !passing()) selectRow(k); });
      on(row, 'focus', () => { if (!swiped(row)) selectRow(k); });
      on(row, 'click', (e) => {
        const m = e as MouseEvent;
        if (m.metaKey || m.ctrlKey || m.shiftKey || m.altKey || m.button !== 0) return;
        e.preventDefault();
        // Touch: first tap selects (and centres), second tap opens.
        if (touched === k) { touched = -1; tapBrings(row, e); return void selectRow(k); }
        if (leaving) return;
        leaving = true;
        selectRow(k);
        try { sessionStorage.setItem('proj', row.pathname); } catch { /* storage is off */ }
        void companion.press().then(() => navigate(row.href));
      });
    });

    if (document.querySelector('.case')) { try { sessionStorage.setItem('proj', location.pathname); } catch { /* storage is off */ } }
    // Project videos autoplay while visible; click or Enter toggles pause.
    const films = [...document.querySelectorAll<HTMLVideoElement>('[data-film]')];
    if (films.length) {
      if (rm) films.forEach((v) => { v.controls = true; });
      else {
        const io = new IntersectionObserver((entries) => entries.forEach((e) => {
          const v = e.target as HTMLVideoElement;
          if (e.isIntersecting && !v.dataset.paused) v.play().catch(() => { v.controls = true; }); else v.pause();
        }), { threshold: 0.35 });
        films.forEach((v) => { io.observe(v); v.tabIndex = 0; });
        cleanups.push(() => io.disconnect());
        const toggle = (v: HTMLVideoElement) => { if (v.paused) { delete v.dataset.paused; v.play().catch(() => {}); } else { v.dataset.paused = '1'; v.pause(); } };
        films.forEach((v) => {
          on(v, 'click', () => toggle(v));
          on(v, 'keydown', (e) => { const k = (e as KeyboardEvent).key; if (k === 'Enter' || k === ' ') { e.preventDefault(); toggle(v); } });
        });
      }
    }

    // Button fill animation origin.
    document.querySelectorAll<HTMLElement>('.btn').forEach((b) => on(b, 'pointerenter', (e) => {
      const r = b.getBoundingClientRect(), p = e as PointerEvent;
      b.style.setProperty('--fx', `${p.clientX - r.left}px`); b.style.setProperty('--fy', `${p.clientY - r.top}px`);
    }));

    // Contact form: typing raises the black hole's heat; a successful send collapses the swarm.
    const form = document.querySelector<HTMLFormElement>('[data-contact]');
    if (form) {
      const status = form.querySelector<HTMLElement>('[data-status]')!;
      const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      const field = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
      const opened = Date.now();
      const valid = (s: string) => /^\S+@\S+\.\S{2,}$/.test(s.trim());
      let lastKey = 0;
      const feed = () => {
        const msg = field('message').value.trim().length;
        companion.heat(0.06 + (field('name').value.trim() ? 0.16 : 0) + (valid(field('email').value) ? 0.22 : 0) + Math.min(1, msg / 140) * 0.56);
        const t = performance.now();
        if (t - lastKey > 420) { lastKey = t; companion.flash(0.8, 0.7); }
      };
      on(form, 'input', feed);
      const say = (key: string, st = '') => { status.textContent = form.dataset[key] ?? ''; status.dataset.state = st; };
      on(form, 'submit', async (e) => {
        e.preventDefault();
        const body = { name: field('name').value, email: field('email').value, message: field('message').value, locale: field('locale').value, website: field('website').value, elapsed: Date.now() - opened };
        if (!body.name.trim() || !valid(body.email) || body.message.trim().length < 10) { audio.result('error'); return say('invalid', 'error'); }
        button.disabled = true; say('sending');
        companion.swallow(0.45, 1.2);
        let ok = false;
        try {
          const res = await fetch(form.action, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
          // Only the endpoint's own answer counts: a 200 from anything else (a misrouted request,
          // a placeholder worker) must not read as sent.
          const data = res.headers.get('content-type')?.includes('json') ? await res.json().catch(() => null) : null;
          ok = res.ok && data?.ok === true;
          if (ok) {
            say('success', 'ok');
            // Copy the text before reset so the letters can animate into the hole.
            const hole = rm ? null : companion.holeAt();
            const fly = hole ? drawIn(form, hole) : null;
            form.reset();
            fly?.();
          }
          else if (res.status === 429) say('limited', 'error');
          else if (res.status === 400 || res.status === 422) say('invalid', 'error');
          else say('failed', 'error');
        } catch { say('failed', 'error'); }
        if (ok) {
          audio.result('success');
          companion.heat(1);
          companion.swallow(1, 1.3).then(() => { companion.ring(1); companion.heat(0.1); companion.release(2.6); });
        } else {
          audio.result('error');
          companion.release(1.2);
        }
        button.disabled = false;
      });
    }
    return () => { companion.hover(null); cleanups.forEach((c) => c()); };
  });
}
