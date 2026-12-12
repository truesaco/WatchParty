// Tiny static server + browser launcher shared by the examples (geolocation needs a secure context: localhost is one).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
export const { chromium, devices } = createRequire(import.meta.url)('playwright');
export async function withPage(contextOptions, fn) {
  const html = await readFile(new URL('./page.html', import.meta.url));
  const server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }).listen(0);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();
    await page.goto(`http://localhost:${server.address().port}/`);
    return await fn(page, context);
  } finally { await browser.close(); server.close(); }
}
