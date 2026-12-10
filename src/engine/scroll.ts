// Smooth scroll on one clock: gsap.ticker drives Lenis, ScrollTrigger reads Lenis.
// Reduced motion uses native scroll without Lenis.
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { prefersReducedMotion } from './env';

gsap.registerPlugin(ScrollTrigger);

let lenis: Lenis | null = null;

export function initScroll() {
  if (lenis || prefersReducedMotion()) return;
  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1, touchMultiplier: 1.2, anchors: false });
  lenis.on('scroll', () => ScrollTrigger.update());
  gsap.ticker.add((time) => lenis?.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}

export const stopScroll = () => lenis?.stop();
export const startScroll = () => lenis?.start();
export function resetScroll() {
  if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
  else scrollTo(0, 0);
}
/** Jump to a saved position (back/forward) and keep Lenis in sync with it. */
export function restoreScroll(y: number) {
  const top = Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight));
  if (lenis) { lenis.resize(); lenis.scrollTo(top, { immediate: true, force: true }); }
  else scrollTo(0, top);
}
export function scrollToTarget(target: string | HTMLElement | number, opts: { immediate?: boolean; duration?: number } = {}) {
  if (lenis) lenis.scrollTo(target, { duration: opts.duration ?? 1.4, immediate: opts.immediate, force: true, easing: (t) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2) });
  else if (typeof target === 'number') scrollTo({ top: target });
  else (typeof target === 'string' ? document.querySelector(target) : target)?.scrollIntoView();
}
