// Renders transparent stills of every figure (fallback without WebGL or with reduced motion, and
// while the swarm loads), plus the link preview and the touch icon.
// Run against the production build served on :4404: node scripts/stills.mjs
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:4404';
const names = JSON.parse(fs.readFileSync('public/figures/figures.json', 'utf8')).figures.map((f) => f.name).filter((n) => !n.startsWith('hand-'));
fs.mkdirSync('public/stills', { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await b.newContext({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 1 })).newPage();
const sizes = {};
for (const name of names) {
  await page.setViewportSize({ width: 1000, height: 1000 });
  await page.goto(`${BASE}/de/?still=${name}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.aspect && window.stillReady, null, { timeout: 30000 });
  const a = Math.min(2.2, Math.max(0.45, Number(await page.evaluate(() => document.documentElement.dataset.aspect))));
  const w = Math.round(700 * Math.sqrt(a)), h = Math.round(700 / Math.sqrt(a));
  await page.setViewportSize({ width: w, height: h });
  await page.evaluate(() => window.stillReady());
  await page.waitForFunction(() => document.documentElement.dataset.still === 'ready', null, { timeout: 30000 });
  const png = await page.screenshot({ type: 'png' });
  // Black background to transparency: the brightest channel becomes the alpha.
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const m = Math.max(data[i], data[i + 1], data[i + 2]);
    const alpha = Math.min(255, Math.round(m * 3));
    if (alpha > 0) {
      const k = 255 / alpha;
      data[i] = Math.min(255, data[i] * k); data[i + 1] = Math.min(255, data[i + 1] * k); data[i + 2] = Math.min(255, data[i + 2] * k);
    }
    data[i + 3] = alpha;
  }
  await sharp(data, { raw: info }).webp({ quality: name === 'face' ? 74 : 60, alphaQuality: 70, effort: 6 }).toFile(`public/stills/${name}.webp`);
  // Smaller copy of the face for phones, shown before the script runs.
  if (name === 'face') await sharp(data, { raw: info }).resize(Math.round(w / 2)).webp({ quality: 70, alphaQuality: 70, effort: 6 }).toFile('public/stills/face-s.webp');
  sizes[name] = [w, h];
}
await page.close();
fs.writeFileSync('src/data/stills.json', JSON.stringify(sizes));

// Link preview (og.png): the first screen with name and face.
const og = await (await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })).newPage();
await og.goto(`${BASE}/`, { waitUntil: 'load' });
await og.addStyleTag({ content: '.frame, .skip-link, .hallo__cue, .hallo__go, .hi { display: none !important } .hallo { min-height: 630px !important; padding-top: 40px !important; padding-left: 64px !important } .hallo__name { font-size: 150px !important } .hallo .ch__fig { height: 540px !important }' });
await og.waitForFunction(() => document.documentElement.classList.contains('gl-on'), null, { timeout: 30000 });
await og.waitForTimeout(5200);
await og.screenshot({ path: 'public/og.png', type: 'png' });
await b.close();
// Touch icon: the face on the page background colour.
await sharp('public/stills/face.webp').resize(180, 180, { fit: 'cover', position: 'top' }).flatten({ background: '#05060c' }).png().toFile('public/apple-touch-icon.png');
console.log(fs.readdirSync('public/stills').map((f) => f + ' ' + Math.round(fs.statSync('public/stills/' + f).size / 1024) + 'k').join('  '));
