#!/usr/bin/env node
// Renders a gameplay sequence as a grid of consecutive frames (fixed-step sim, one capture every N steps).
//   node tools/strip.js --url "?room=..." --setup "js" --steps "right+jump:12,right:6,..." --every 4 --out strip.png
const { chromium } = require('playwright'); const { execFileSync } = require('child_process'); const fs = require('fs'); const path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  await p.goto('http://localhost:8377/?shot=1&mute=1&notitle=1&' + arg('url', 'room=mothroot_01'));
  await p.waitForFunction(() => window.game && game.room && game.state === 'play', null, { timeout: 30000 }); await p.waitForTimeout(2500);
  if (arg('setup')) await p.evaluate(arg('setup'));
  const every = +arg('every', 4), tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'strip')); const files = [];
  const seq = []; for (const part of arg('steps', '').split(',').filter(Boolean)) { const [k, n] = part.split(':'); for (let i = 0; i < +n; i++) seq.push(k === '-' ? '' : k); }
  for (let i = 0; i < seq.length; i++) {
    await p.evaluate(k => { game.freeze = false; game.sim([[1, k]]); game.updateCamera(1 / 120); }, seq[i]);
    if (i % every === every - 1) { await p.evaluate(() => { const P = game.player, iv = P.invul; P.invul = 0; game.freeze = true; setTimeout(() => { P.invul = iv; }, 60); }); await p.waitForTimeout(90); const f = path.join(tmp, `f${String(files.length).padStart(3, '0')}.png`); await p.screenshot({ path: f }); files.push(f); }
  }
  await b.close();
  execFileSync('python3', [path.join(__dirname, 'montage.py'), arg('out', 'strip.png'), arg('cols', '6'), '320', ...files, '--nolabel']);
})();
