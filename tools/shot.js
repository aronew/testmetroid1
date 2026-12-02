#!/usr/bin/env node
// Headless screenshot / smoke-test driver.
//   node tools/shot.js --url "?room=mothroot_01&shot=1" --out shot.png [--wait 1500] [--keys "right:800,jump:200"] [--eval "js"] [--w 1920 --h 1080]
const { chromium } = require('playwright');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const KEY = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', jump: 'KeyZ', attack: 'KeyX', dash: 'KeyC', cast: 'KeyV', bow: 'KeyF', grapple: 'KeyE', heal: 'KeyQ', map: 'KeyM' };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const w = +arg('w', 1920), h = +arg('h', 1080);
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errs = []; p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  await p.goto((arg('base', 'http://localhost:8377/')) + (arg('url', '?shot=1')));
  await p.waitForFunction(() => window.game && window.game.room && window.game.state, null, { timeout: 30000 }).catch(e => errs.push('boot timeout'));
  await p.waitForTimeout(+arg('wait', 1500));
  const keys = arg('keys', '');
  for (const part of keys.split(',').filter(Boolean)) {
    const [names, ms] = part.split(':'); const ks = names.split('+').filter(k => k !== 'wait');
    for (const k of ks) await p.keyboard.down(KEY[k] || k);
    await p.waitForTimeout(+ms || 100);
    for (const k of ks) await p.keyboard.up(KEY[k] || k);
  }
  const ev = arg('eval'); if (ev) console.log('eval:', JSON.stringify(await p.evaluate(ev)));
  if (arg('post')) await p.waitForTimeout(+arg('post'));
  await p.screenshot({ path: arg('out', 'shot.png') });
  const info = await p.evaluate(() => window.game ? ({ room: game.room && game.room.id, state: game.state, px: game.player && [+game.player.x.toFixed(2), +game.player.y.toFixed(2)], enemies: game.enemies.length, hp: game.save.hp }) : null);
  console.log(JSON.stringify(info)); if (errs.length) console.log('ERRORS:\n' + [...new Set(errs)].slice(0, 12).join('\n'));
  await b.close();
})();
