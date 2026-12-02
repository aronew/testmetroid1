#!/usr/bin/env node
// Batch screenshots: node tools/tour.js <outDir> [--w 1280 --h 720] < list   where each line is  name|query|optional js to eval before the shot
const { chromium } = require('playwright'); const fs = require('fs');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
(async () => {
  const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
  const lines = fs.readFileSync(0, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +arg('w', 1280), height: +arg('h', 720) } });
  p.on('pageerror', e => console.log('PAGEERROR', e.message));
  for (const line of lines) {
    const [name, query, js] = line.split('|');
    try {
      await p.goto('http://localhost:8377/?shot=1&mute=1&' + query);
      await p.waitForFunction(() => window.game && window.game.room && window.game.state === 'play', null, { timeout: 40000 });
      await p.waitForTimeout(+arg('wait', 2500));
      let r = ''; if (js) r = JSON.stringify(await p.evaluate(js));
      await p.waitForTimeout(js ? 900 : 100);
      await p.screenshot({ path: `${out}/${name}.png` }); console.log(name, 'ok', r);
    } catch (e) { console.log(name, 'FAILED', e.message.split('\n')[0]); }
  }
  await b.close();
})();
