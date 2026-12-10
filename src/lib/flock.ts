// Wraps each letter of a label in a span with an index (--i) for the staggered link hover.
// Callers set aria-label on the link, since the markup splits the text.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function flock(label: string) {
  let i = 0;
  return label
    .split(' ')
    .map((w) => `<span class="w">${[...w].map((c) => `<span class="c" style="--i:${i++}">${esc(c)}</span>`).join('')}</span>`)
    .join(' ');
}
