// Verifies the background video band plays in real browsers under normal, phone,
// reduced-motion, data-saver and autoplay-blocked (iOS Low Power Mode style) conditions.
// Run with: npm test   (builds the site, then drives Chromium, WebKit and Firefox)
// Against a deployed site: TEST_URL=https://your.site/path/ node --test tests/
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium, webkit, firefox } = require('playwright-core');
const PORT = 4401;
const LIVE = process.env.TEST_URL; // e.g. TEST_URL=https://example.com/ to test a deployed site
const URL_ = LIVE || `http://localhost:${PORT}/`;
const root = path.resolve(import.meta.dirname, '..');
let server;

before(async () => {
  if (LIVE) return;
  server = spawn(process.execPath, [path.join(root, 'node_modules/astro/astro.js'), 'preview', '--port', String(PORT)], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(URL_)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server did not start');
});
after(() => server && server.kill());

const engines = { chromium, webkit, firefox };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };

const state = (page) => page.evaluate(() => {
  const v = document.querySelector('[data-vband]');
  const b = document.querySelector('[data-vctl]');
  return { playing: !v.paused, t: v.currentTime, src: v.currentSrc.split('/').pop(), w: v.videoWidth, btnVisible: !b.hidden && getComputedStyle(b).display !== 'none' };
});

async function open(browser, ctxOpts = {}, init) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...ctxOpts });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  if (init) await page.addInitScript(init);
  await page.goto(URL_, { waitUntil: 'load' });
  await page.evaluate(() => { const b = document.querySelector('.vband'); window.scrollTo(0, b.offsetTop - 120); });
  return { context, page, errors };
}
const tap = (page, hasTouch) => (hasTouch ? page.touchscreen.tap(200, 150) : page.mouse.click(200, 150));
const waitPlaying = (page, ms = 10000) => page.waitForFunction(() => { const v = document.querySelector('[data-vband]'); return !v.paused && v.currentTime > 0.3; }, null, { timeout: ms });

// Simulates a browser that refuses autoplay until the visitor interacts (iOS Low Power Mode, strict settings).
const BLOCK_AUTOPLAY = () => {
  const orig = HTMLMediaElement.prototype.play;
  let allowed = false;
  const unlock = () => { allowed = true; };
  ['touchend', 'pointerup', 'click', 'keydown'].forEach((g) => document.addEventListener(g, unlock, true));
  HTMLMediaElement.prototype.play = function () {
    return allowed ? orig.call(this) : Promise.reject(new DOMException('play() blocked', 'NotAllowedError'));
  };
};
// Simulates Chrome Data Saver on a 2G connection.
const DATA_SAVER = () => {
  Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '2g', addEventListener() {} }, configurable: true });
};

for (const [name, type] of Object.entries(engines)) {
  describe(`video band in ${name}`, () => {
    let browser;
    before(async () => { browser = await type.launch(); });
    after(async () => browser && browser.close());

    const scenarios = [
      ['normal desktop', {}, undefined],
      ['phone viewport', name === 'firefox' ? PHONE : { ...PHONE, isMobile: true }, undefined],
      ['reduced motion enabled', { reducedMotion: 'reduce' }, undefined],
      ['data saver on a 2G connection', {}, DATA_SAVER],
    ];
    for (const [label, opts, init] of scenarios) {
      test(`plays: ${label}`, async () => {
        const { context, page, errors } = await open(browser, opts, init);
        try {
          await waitPlaying(page);
          const a = await state(page);
          await page.waitForTimeout(1500);
          const b = await state(page);
          assert.ok(b.t - a.t > 1.0, `video did not advance (${a.t} -> ${b.t})`);
          assert.ok(a.w > 0, 'video has no decoded frames');
          assert.equal(a.btnVisible, false, 'Pause button must not show in the first seconds');
          assert.deepEqual(errors, [], 'page errors: ' + errors.join(' | '));
        } finally { await context.close(); }
      });
    }

    test('autoplay refused by browser (low power): no Play button, first tap starts it', async () => {
      const { context, page } = await open(browser, name === 'firefox' ? PHONE : { ...PHONE, isMobile: true }, BLOCK_AUTOPLAY);
      try {
        await page.waitForTimeout(1500);
        const before = await state(page);
        assert.equal(before.playing, false, 'should be blocked before any interaction');
        const labels = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null).map((b) => (b.textContent + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase()));
        assert.ok(!labels.some((l) => l.includes('play')), 'a Play button must not exist: ' + labels);
        await tap(page, true);
        await waitPlaying(page, 8000);
      } finally { await context.close(); }
    });

    test('Pause button appears after 5s, pauses, and tapping the video resumes it', async () => {
      const { context, page } = await open(browser);
      try {
        await waitPlaying(page);
        await page.waitForTimeout(2500);
        assert.equal((await state(page)).btnVisible, false, 'hidden at ~3s');
        await page.waitForFunction(() => !document.querySelector('[data-vctl]').hidden, null, { timeout: 8000 });
        const shownAt = (await state(page)).t;
        assert.ok(shownAt >= 4.8, `Pause appeared too early (${shownAt}s)`);
        await page.click('[data-vctl]');
        await page.waitForTimeout(400);
        let s = await state(page);
        assert.equal(s.playing, false, 'pause should pause');
        assert.equal(s.btnVisible, false, 'button hides once paused (no Play button)');
        await page.click('.vband', { position: { x: 300, y: 100 } });
        await waitPlaying(page, 6000);
      } finally { await context.close(); }
    });

    test('pauses when scrolled away and resumes when back', async () => {
      const { context, page } = await open(browser);
      try {
        await waitPlaying(page);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForFunction(() => document.querySelector('[data-vband]').paused, null, { timeout: 5000 });
        await page.evaluate(() => { const b = document.querySelector('.vband'); window.scrollTo(0, b.offsetTop - 120); });
        await waitPlaying(page, 6000);
      } finally { await context.close(); }
    });
  });
}

for (const [name, type] of Object.entries(engines)) {
  test(`pages navigate without a reload in ${name}`, async () => {
    const browser = await type.launch();
    const { context, page, errors } = await open(browser);
    try {
      await page.evaluate(() => { window.__spa = 'still-here'; });
      const pages = [['Services', 'services', /services/i], ['Work', 'work', /real Australian shops/i], ['About', 'about', /Experienced engineers/i], ['Contact', 'contact', /getting in the way/i]];
      for (const [label, slug, heading] of pages) {
        await page.locator('header.nav').getByRole('link', { name: label, exact: true }).first().click().catch(async () => { await page.locator('header.nav a.btn').click(); });
        await page.waitForURL(new RegExp(`/${slug}/$`));
        await page.waitForFunction((re) => new RegExp(re, 'i').test(document.querySelector('main').innerText), heading.source);
        assert.equal(await page.evaluate(() => window.__spa), 'still-here', `${slug}: full page reload happened`);
      }
      await page.goBack();
      await page.waitForURL(/\/about\/$/);
      await page.locator('header.nav').getByRole('link', { name: 'Services', exact: true }).click();
      await page.waitForURL(/\/services\/$/);
      await page.locator('a.logo').click();
      await page.waitForURL((u) => !/\/(services|work|about|contact)\/$/.test(u.pathname));
      assert.equal(await page.evaluate(() => window.__spa), 'still-here', 'reloaded returning home');
      await page.evaluate(() => { const b = document.querySelector('.vband'); window.scrollTo(0, b.offsetTop - 120); });
      await waitPlaying(page, 10000);
      assert.deepEqual(errors, [], 'page errors: ' + errors.join(' | '));
    } finally { await context.close(); await browser.close(); }
  });
}

test('every page is served with a title and canonical', async () => {
  for (const p of ['', 'services/', 'work/', 'about/', 'contact/', 'gold-coast/', 'brisbane/', 'gold-coast-hinterland/']) {
    const html = await (await fetch(URL_ + p)).text();
    assert.match(html, /<title>[^<]{20,}<\/title>/, p);
    assert.match(html, /rel="canonical"/, p);
  }
});

test('video files are served', async () => {
  for (const f of ['hero-loop.mp4', 'hero-loop.webm', 'hero-poster.webp']) {
    const r = await fetch(URL_ + f, { headers: { Range: 'bytes=0-99' } });
    assert.ok([200, 206].includes(r.status), `${f} -> ${r.status}`);
  }
});
