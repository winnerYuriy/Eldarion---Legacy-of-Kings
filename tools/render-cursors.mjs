// Малює PNG курсорів (1x — 32 px, 2x — 64 px) з src/app/cursors/*.svg.
// Використання: node tools/render-cursors.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const dir = 'src/app/cursors';
const browser = await chromium.launch();
for (const [scale, suffix] of [[1, ''], [2, '@2x']]) {
  const page = await browser.newPage({ viewport: { width: 32, height: 32 }, deviceScaleFactor: scale });
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.svg'))) {
    const svg = readFileSync(`${dir}/${file}`, 'utf8');
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:32px;height:32px}</style>${svg}`);
    await page.screenshot({ path: `${dir}/${file.replace('.svg', `${suffix}.png`)}`, omitBackground: true });
  }
}
await browser.close();
