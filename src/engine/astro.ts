// Astro ClientRouter adapter. Call start(setup) once from the layout's <script>.
// The leave animation runs in parallel with fetching the next page, so transitions add no latency.
import { boot, cleanup, enter, leave, syncFlags } from './index';

let navigating = false;
// Back/forward: restore the saved scroll position instead of jumping to the top.
let traverse = false;

export function start(setup?: () => void) {
  document.addEventListener('astro:before-preparation', (e) => {
    navigating = true;
    traverse = e.navigationType === 'traverse';
    // Not `data-nav`: that attribute is already used by the rail's chapter links.
    document.documentElement.dataset.arrive = e.navigationType;
    const load = e.loader;
    e.loader = async () => { await Promise.all([leave(), load()]); };
  });
  document.addEventListener('astro:before-swap', () => cleanup());
  document.addEventListener('astro:after-swap', () => {
    syncFlags(); // Astro replaces <html> attributes; restore flags before paint
    document.documentElement.dataset.arrive = traverse ? 'traverse' : 'push';
  });
  document.addEventListener('astro:page-load', () => {
    if (!navigating) return void boot(setup); // first load; boot is idempotent
    navigating = false;
    // Astro has already put a history entry back at its saved scroll position.
    const saved = traverse ? Number((history.state as { scrollY?: number } | null)?.scrollY ?? scrollY) : undefined;
    traverse = false;
    enter({ restore: saved });
  });
  // Module scripts run after parsing: boot now instead of waiting for the first astro:page-load.
  boot(setup);
}
