// Lazy-loaded sound engine (src/sound). Every method is a no-op until it is loaded and enabled.
import type { Sound } from '../sound/sound';

let sound: Sound | null = null;
let loading: Promise<Sound | null> | null = null;

export function loadSound(): Promise<Sound | null> {
  loading ??= import('../sound/sound')
    .then((m) => (sound = m.createSound({ storageKey: 'begleiter-ton' })))
    .catch(() => null);
  return loading;
}

const pan = (x?: number) => (x === undefined ? 0 : Math.max(-1, Math.min(1, (x / innerWidth) * 2 - 1)) * 0.7);

export const audio = {
  get enabled() { return sound?.enabled ?? false; },
  async toggle() { const s = await loadSound(); return s ? s.toggle() : false; },
  chapter(i: number, total: number) { sound?.setChapter(i, total); },
  progress(p: number) { sound?.setProgress(p); },
  energy(e: number) { sound?.setEnergy(e); },
  hover(kind: 'link' | 'figure' | 'project' = 'link', x?: number) { sound?.hover(kind, pan(x)); },
  click(x?: number) { sound?.click(pan(x)); },
  whoosh(intensity = 0.6) { sound?.whoosh(intensity); },
  result(kind: 'success' | 'error') { sound?.result(kind); },
};
