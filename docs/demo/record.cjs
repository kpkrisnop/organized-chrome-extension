// Records preview.html as demo.gif and demo.jpg, for the README: node docs/demo/record.cjs
// Needs ffmpeg, the font Inter, and Playwright with its Chromium. Playwright is not a dependency of Tabonize:
// install it elsewhere and say where, for example PLAYWRIGHT=../OpenCart/node_modules/@playwright/test node docs/demo/record.cjs
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync, statSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT ? resolve(process.env.PLAYWRIGHT) : 'playwright');

const FPS = 20, MAX_MB = 3, SCALE = 1.5; // SCALE: 1500 pixels wide, so the text stays sharp at 800 on a fine screen
const gif = join(__dirname, 'demo.gif'), jpg = join(__dirname, 'demo.jpg');

(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tabonize-demo-'));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 712 }, deviceScaleFactor: SCALE, colorScheme: 'light' });
    const problems = [];
    page.on('pageerror', (e) => problems.push(String(e)));
    page.on('request', (r) => { if (!/^(file|data|about):/.test(r.url())) problems.push('Network request: ' + r.url()); });
    await page.goto(pathToFileURL(join(__dirname, 'preview.html')).href + '#record');
    await page.evaluate('ready'); // the frames, their CSS and the fonts
    const [length, still] = await page.evaluate('[T, STILL]');
    const frames = Math.round(length * FPS);
    for (let i = 0; i < frames; i++) {
      await page.evaluate((t) => window.seek(t), i / FPS);
      await page.screenshot({ path: join(dir, String(i).padStart(4, '0') + '.png') });
    }
    await page.evaluate((t) => window.seek(t), still);
    await page.screenshot({ path: jpg, type: 'jpeg', quality: 88 });
    if (problems.length) throw new Error(problems.join('\n'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(dir, '%04d.png'),
      '-filter_complex', '[0]split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', '-loop', '0', gif]);
    const mb = statSync(gif).size / 1e6;
    console.log('demo.gif', frames + ' frames,', length + ' s,', mb.toFixed(2) + ' MB');
    console.log('demo.jpg', (statSync(jpg).size / 1e3).toFixed(0) + ' kB');
    if (mb > MAX_MB) throw new Error('demo.gif is larger than ' + MAX_MB + ' MB');
  } finally { await browser.close(); rmSync(dir, { recursive: true }); }
})().catch((e) => { console.error(e.message); process.exit(1); });
