import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { DOMParser } from '@xmldom/xmldom';
import sharp from 'sharp';

const dir = new URL('./cards/', import.meta.url);
const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
const names = (await readdir(dir)).filter(name => name.endsWith('.svg'));
const parser = new DOMParser({
  onError(level, message) { throw new Error(`${level}: ${message}`); },
});

const pictures = [...readme.matchAll(/<picture>(.*?)<\/picture>/g)];
assert.equal(pictures.length, 16);
assert.equal((readme.match(/<a href=/g) ?? []).length, 8);
assert.equal(names.length, pictures.length * 2);
for (const [, markup] of pictures) {
  assert.match(markup, /media="\(prefers-color-scheme: dark\)"/);
  assert.match(markup, /alt="[^"]+"/);
  const [, id, percent] = markup.match(/src="profile\/cards\/([\w-]+)-light.svg" width="(\d+)%"/);
  assert.ok(markup.includes(`srcset="profile/cards/${id}-dark.svg"`));
  for (const mode of ['light', 'dark']) {
    const file = `${id}-${mode}.svg`;
    const svg = await readFile(new URL(file, dir), 'utf8');
    const doc = parser.parseFromString(svg, 'image/svg+xml');
    const root = doc.documentElement;
    assert.equal(root.namespaceURI, 'http://www.w3.org/2000/svg', file);
    assert.equal(root.localName, 'svg', file);
    assert.equal(root.getAttribute('width'), { 100: '1280', 49: '630', 23: '300' }[percent], file);
    if (id === 'header') assert.equal(root.getAttribute('height'), '420');
    const markupOnly = svg.replace(/(data:font\/woff2;base64,)[\w+/=]+/g, '$1');
    assert.doesNotMatch(markupOnly, /<(?:script|foreignObject|image|animate|a)\b|\son\w+=|@import|:hover|url\((?!data:font\/woff2;base64,)|\bNaN\b|\bundefined\b/i, file);
    assert.match(svg, /prefers-reduced-motion:\s*reduce/, file);
    assert.match(svg, /@keyframes/, file);
    const [, base64] = svg.match(/data:font\/woff2;base64,([A-Za-z0-9+/=]+)/);
    assert.equal(Buffer.from(base64, 'base64').toString('ascii', 0, 4), 'wOF2', file);
    // Also make the SVG decoder parse and rasterize the completed, static state.
    await sharp(Buffer.from(svg)).resize({ width: 300 }).png().toBuffer();
  }
}
console.log(`Verified ${names.length} SVGs, ${pictures.length} theme pairs and 8 linked cards.`);
