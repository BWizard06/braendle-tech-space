// Browser check for back/forward navigation between home and project pages (URL, scroll restore, rail).
// Run: node scripts/back.mjs [base=http://localhost:4324]
import { chromium } from 'playwright';
const base = process.argv[2] ?? 'http://localhost:4324';
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
const state = () => page.evaluate(() => ({ path: location.pathname + location.hash, y: Math.round(scrollY), home: !!document.querySelector('[data-home]'), h1: document.querySelector('h1')?.textContent?.trim(), hist: history.state && typeof history.state.index }));
const fails = [];
const expect = (name, ok, got) => { console.log(ok ? 'ok  ' : 'FAIL', name, JSON.stringify(got)); if (!ok) fails.push(name); };

await page.goto(base + '/de/', { waitUntil: 'load' });
await page.waitForTimeout(2500);

// 1. Follow an in-page link first (it must not wipe the history state), then open a project.
await page.click('a[href="#projects"]');
await page.waitForTimeout(3200);
const before = await state();
expect('in-page link keeps the history state', before.hist === 'number', before);
await page.click('[data-proj="2"]');
await page.waitForURL(/\/projects\//, { timeout: 8000 });
await page.waitForTimeout(1800);
const onProject = await state();
expect('project opened', !onProject.home && /projects/.test(onProject.path), onProject);

// 2. Back: the home page at its previous scroll position.
await page.goBack();
await page.waitForTimeout(2200);
const back = await state();
expect('back shows the home page', back.home, back);
expect('back restores the scroll position', Math.abs(back.y - before.y) < 6, { before: before.y, back: back.y });
const row = await page.evaluate(() => document.querySelector('.prow.is-on')?.getAttribute('data-proj'));
expect('the opened project is the selected row', row === '2', row);

// 3. Forward, then on to the next project, then back twice.
await page.goForward();
await page.waitForTimeout(1800);
const fwd = await state();
expect('forward shows the project again', !fwd.home && fwd.path === onProject.path, fwd);
await page.evaluate(() => document.querySelector('.next__link').scrollIntoView({ block: 'center' }));
await page.waitForTimeout(700);
const yProject = (await state()).y;
await page.click('.next__link');
await page.waitForTimeout(2200);
const next = await state();
expect('next project opened at the top', next.path !== onProject.path && next.y < 6, next);
await page.goBack();
await page.waitForTimeout(2000);
const back2 = await state();
expect('back to the first project, where it was left', back2.path === onProject.path && Math.abs(back2.y - yProject) < 6, { ...back2, left: yProject });
await page.goBack();
await page.waitForTimeout(2200);
const back3 = await state();
expect('back to the home page again', back3.home && Math.abs(back3.y - before.y) < 6, back3);

// 4. The rail after coming back: the lit stop matches the chapter on screen, a click lights the
// clicked stop, and the key 1 jumps to the first chapter.
const rail = () => page.evaluate(() => {
  const links = [...document.querySelectorAll('.rail__a')];
  const grain = document.querySelector('[data-rail-grain]')?.getBoundingClientRect();
  const near = links.map((a) => { const b = a.getBoundingClientRect(); return Math.abs(b.left + b.width / 2 - (grain ? grain.left + grain.width / 2 : -999)); });
  return { on: links.findIndex((a) => a.classList.contains('is-on')), flock: near.indexOf(Math.min(...near)), y: Math.round(scrollY) };
});
const r0 = await rail();
expect('after back: the rail shows "Projekte" (stop 4), and its flock rests there', r0.on === 4 && r0.flock === 4, r0);
await page.click('.rail__a[data-nav="1"]');
await page.waitForTimeout(3200);
const r1 = await rail();
expect('after back: a click on "Über mich" lights it (stop 1)', r1.on === 1 && r1.flock === 1, r1);
await page.keyboard.press('1');
await page.waitForTimeout(3200);
const r2 = await rail();
expect('after back: the key 1 goes to the first chapter', r2.on === 0 && r2.flock === 0 && r2.y < 6, r2);
const ring = await page.evaluate(() => { const el = document.activeElement; return el ? `${el.tagName} ${getComputedStyle(el).outlineStyle}` : ''; });
expect('the heading that takes the focus after a key jump shows no ring', /^H[12] none$/.test(ring), ring);

await b.close();
console.log(errors.length ? 'CONSOLE ERRORS\n' + errors.join('\n') : 'no console errors');
console.log(fails.length ? `${fails.length} FAILED` : 'all passed');
process.exit(fails.length ? 1 : 0);
