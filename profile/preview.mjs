import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

function example(readme, theme) {
  const images = readme
    .replace(/<source [^>]*prefers-color-scheme[^>]*>/g, '')
    .replaceAll('-light.svg', `-${theme}.svg`);
  return `<section id="${theme}"><div class="readme">${images}</div></section>`;
}

async function page() {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GitHub profile · Local preview</title>
<style>
  * { box-sizing: border-box }
  html { scroll-padding-top: 57px }
  body { margin: 0; background: #0d1117; font: 14px system-ui, sans-serif }
  nav { position: sticky; top: 0; z-index: 1; background: #161b22; color: #f0f6fc; border-bottom: 1px solid #30363d }
  nav div { display: flex; align-items: center; gap: 24px; max-width: 964px; height: 56px; margin: auto; padding: 0 30px }
  nav strong { margin-right: auto }
  nav a { text-decoration: none; color: #e6edf3 }
  nav a:hover, nav a:focus { text-decoration: underline }
  section { padding: 28px 16px }
  #light { background: #fff; --line: #d1d9e0 }
  #dark { background: #0d1117; --line: #3d444d }
  .readme { max-width: 960px; border: 1px solid var(--line); margin: auto; padding: 30px; border-radius: 8px }
  p { font: 16px/1.5 system-ui, sans-serif; margin: 0 0 16px }
  p:last-child { margin: 0 }
  a { text-decoration: none }
  img { height: auto; max-width: 100%; vertical-align: middle }
  @media(max-width: 700px) {
    nav div { padding: 0 14px; gap: 16px }
    section { padding: 10px 0 }
    .readme { padding: 10px; border: 0 }
    p { font-size: 7px; margin-bottom: 8px }
  }
</style>
<nav><div><strong>README preview</strong><a href="#light">Light</a><a href="#dark">Dark</a></div></nav>
${example(readme, 'light')}
${example(readme, 'dark')}
</html>`;
}

// Keep a file preview available when the local server has stopped.
await mkdir(new URL('./data/', import.meta.url), { recursive: true });
await writeFile(new URL('./data/preview.html', import.meta.url),
  (await page()).replaceAll('="profile/cards/', '="../cards/'));

const server = createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://localhost');
    res.setHeader('Cache-Control', 'no-store');
    if (pathname === '/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(await page());
    }
    if (/^\/profile\/cards\/[a-z0-9-]+\.svg$/.test(pathname)) {
      const bytes = await readFile(new URL('.' + pathname.slice('/profile'.length), import.meta.url));
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      return res.end(bytes);
    }
    res.writeHead(404).end();
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});
server.listen(Number(process.env.PORT ?? 4183), '127.0.0.1', () => {
  console.log(`Preview: http://127.0.0.1:${server.address().port}/`);
});
