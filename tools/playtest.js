#!/usr/bin/env node
// Scripted physics/gameplay checks run in headless Chromium through game.sim().
const { chromium } = require('playwright');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://localhost:8377/' + arg('url', '?room=mothroot_01&shot=1&mute=1'));
  await p.waitForFunction(() => window.game && window.game.room && window.game.state === 'play', null, { timeout: 30000 });
  const run = async (name, fn, a) => { try { console.log(name, JSON.stringify(await p.evaluate(fn, a))); } catch (e) { console.log(name, 'FAILED', e.message.split('\n')[0]); } };
  const file = arg('script'); if (file) { const tests = require(require('path').resolve(file)); for (const t of tests) await run(t.name, t.fn, t.arg); }
  if (arg('out')) await p.screenshot({ path: arg('out') });
  if (errs.length) console.log('ERRORS:\n' + [...new Set(errs)].slice(0, 10).join('\n'));
  await b.close();
})();
