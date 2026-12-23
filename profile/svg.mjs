import { readFile } from 'node:fs/promises';
import * as icons from 'simple-icons';
import subsetFont from 'subset-font';

const logos = new Map(Object.values(icons).map(icon => [icon.slug, icon.path]));
const font = await readFile(new URL(import.meta.resolve(
  '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-600-normal.woff2'
)));
const subsets = new Map();

export function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export function mix(left, right, fraction) {
  const channels = [1, 3, 5].map(i => {
    const from = parseInt(left.slice(i, i + 2), 16);
    const to = parseInt(right.slice(i, i + 2), 16);
    return Math.round(from + (to - from) * fraction).toString(16).padStart(2, '0');
  });
  return '#' + channels.join('');
}

// Seven rows of bits. Keep the lettering and the UI symbols on the same grid.
const alphabet = {
  A:[14,17,17,31,17,17,17], B:[30,17,17,30,17,17,30], C:[15,16,16,16,16,16,15],
  D:[30,17,17,17,17,17,30], E:[31,16,16,30,16,16,31], F:[31,16,16,30,16,16,16],
  G:[15,16,16,23,17,17,15], H:[17,17,17,31,17,17,17], I:[31,4,4,4,4,4,31],
  J:[7,2,2,2,2,18,12], K:[17,18,20,24,20,18,17], L:[16,16,16,16,16,16,31],
  M:[17,27,21,21,17,17,17], N:[17,25,25,21,19,19,17], O:[14,17,17,17,17,17,14],
  P:[30,17,17,30,16,16,16], Q:[14,17,17,17,21,18,13], R:[30,17,17,30,20,18,17],
  S:[15,16,16,14,1,1,30], T:[31,4,4,4,4,4,4], U:[17,17,17,17,17,17,14],
  V:[17,17,17,17,17,10,4], W:[17,17,17,21,21,27,17], X:[17,17,10,4,10,17,17],
  Y:[17,17,10,4,4,4,4], Z:[31,1,2,4,8,16,31],
  '0':[14,17,19,21,25,17,14], '1':[4,12,4,4,4,4,14], '2':[14,17,1,2,4,8,31],
  '3':[30,1,1,14,1,1,30], '4':[2,6,10,18,31,2,2], '5':[31,16,16,30,1,1,30],
  '6':[14,16,16,30,17,17,14], '7':[31,1,2,4,8,8,8], '8':[14,17,17,14,17,17,14],
  '9':[14,17,17,15,1,1,14], '-':[0,0,0,31,0,0,0], '.':[0,0,0,0,0,0,4],
};

export function letters(name) {
  const columns = [];
  const plain = name.normalize('NFD').replace(/\p{Mark}/gu, '').toUpperCase().replaceAll('Đ', 'D');
  for (const letter of plain) {
    if (letter === ' ') {
      columns.push([], [], []);
      continue;
    }
    const mask = alphabet[letter];
    if (!mask) throw new Error(`No pixel glyph for '${letter}'`);
    for (let i = 4; i >= 0; i--) columns.push(mask.map(row => Boolean(row & (1 << i))));
    columns.push([]);
  }
  return columns.slice(0, -1);
}

const motifs = {
  branch: [96, 99, 35, 34, 60, 96, 96],
  stack: [119, 119, 119, 0, 119, 119, 119],
  stats: [1, 1, 5, 5, 21, 21, 85],
  code: [0, 18, 34, 65, 34, 18, 0],
  calendar: [34, 127, 65, 127, 85, 73, 127],
  folder: [112, 79, 65, 127, 65, 65, 127],
  prompt: [0, 32, 16, 8, 16, 39, 0],
  pin: [28, 34, 42, 34, 20, 8, 0],
  arrow: [0, 31, 3, 5, 9, 17, 32],
  music: [15, 9, 9, 9, 11, 59, 56],
  book: [54, 73, 73, 73, 73, 127, 8],
  chip: [42, 127, 99, 107, 99, 127, 42],
  gamepad: [0, 62, 73, 93, 75, 54, 0],
  check: [0, 1, 3, 70, 108, 56, 16],
};

const round = n => Math.round(n * 100) / 100;
export function rect(x, y, w, h, fill, radius = 0, attrs = '') {
  return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="${round(radius)}" fill="${fill}"${attrs}/>`;
}

export function square(x, y, size, color, delay, effect = 'pop') {
  const attrs = delay === undefined ? '' : motion(effect, delay);
  return rect(x, y, size, size, color, size * 0.16, attrs);
}

export function motion(effect, delay = 0) {
  return ` class="${effect}" style="--d:${Math.round(delay)}ms"`;
}

export function symbol(key, x, y, width, fill, delay = 0) {
  const pixels = motifs[key] ?? motifs.folder;
  const step = width / 7;
  let out = '';
  pixels.forEach((mask, row) => {
    for (let col = 0; col < 7; col++) {
      if (mask & (64 >> col)) {
        out += square(x + col * step, y + row * step, step * 0.94, fill, delay + (col + row) * 23);
      }
    }
  });
  return out;
}

export function logo(key, x, y, size, fill) {
  const path = logos.get(key);
  const glyph = path ? `<path d="${path}" fill="${fill}"/>`
    : `<path d="M3 4h18v16H3z M9 9l-3 3 3 3m6-6 3 3-3 3" fill="none" stroke="${fill}" stroke-width="1.8"/>`;
  return `<g transform="translate(${x} ${y}) scale(${size / 24})">${glyph}</g>`;
}

// Geometry and text use the completed state. Only motion-capable clients opt in.
// A delayed cycle wraps after the clear, so each build ripples even on repeat.
const animation = `
@media (prefers-reduced-motion: no-preference) {
  .pop,.flip,.drop,.rise,.trace,.spark,.sweep,.fill {
    transform-box:fill-box;transform-origin:center;
    animation:pop 12s cubic-bezier(.24,.75,.26,1) var(--d,0ms) infinite both
  }
  .flip{animation-name:flip}
  .drop{animation-name:drop}
  .rise{animation-name:rise}
  .trace{animation-name:trace;transform-origin:top}
  .spark{animation-name:spark}
  .sweep{animation-name:sweep}
  .fill{animation-name:fill}
}
@media (prefers-reduced-motion: reduce) {
  *{animation:none!important}
}
@keyframes pop {
  0%,98%,100%{opacity:0;transform:scale(.15)}
  2%{opacity:1;transform:scale(1.09)}
  3.3%,94%{opacity:1;transform:scale(1)}
}
@keyframes rise {
  0%,98%,100%{opacity:0;transform:translateY(6px)}
  3%,94%{opacity:1;transform:translateY(0)}
}
@keyframes trace {
  0%,98%,100%{transform:scaleY(0)}
  8%,94%{transform:scaleY(1)}
}
@keyframes flip {
  0%,98%,100%{opacity:0;transform:scaleX(.02) skewY(-7deg)}
  3%,94%{opacity:1;transform:scaleX(1) skewY(0deg)}
}
@keyframes drop {
  0%,98%,100%{opacity:0;transform:translateY(-24px)}
  3%,94%{opacity:1;transform:translateY(0)}
}
@keyframes sweep {
  0%,98%,100%{opacity:0;transform:scale(.4)}
  2%,12%,20%,94%{opacity:1;transform:scale(1);fill:var(--ink)}
  16%{opacity:1;transform:scale(1.06);fill:var(--glow)}
}
@keyframes spark {
  0%,12%,100%{opacity:0;transform:scale(1)}
  1.4%,7%{opacity:1;transform:scale(1.17)}
}
/* Some SVG image decoders omit the motion preference of the embedding page. */
#still:target * { animation:none!important }
@keyframes fill {
  0%,98%,100%{opacity:0;transform:scaleY(.3)}
  1.6%,94%{opacity:1;transform:scaleY(1)}
}`;

export class Canvas {
  constructor(theme, width, height) {
    this.theme = theme;
    this.width = width;
    this.height = height;
    this.items = [];
    this.chars = new Set();
  }

  add(...parts) {
    this.items.push(...parts);
  }

  text(value, x, y, size, fill = this.theme.text, { anchor = 'start', max, delay, spacing = 0 } = {}) {
    const text = String(value);
    for (const char of text) this.chars.add(char);
    if (max) size = Math.min(size, max / [...text].length / 0.601);
    const attrs = delay === undefined ? '' : motion('rise', delay);
    this.add(`<text x="${round(x)}" y="${round(y)}" text-anchor="${anchor}" fill="${fill}" font-size="${round(size)}" letter-spacing="${spacing}"${attrs}>${escape(text)}</text>`);
  }

  heading(icon, title) {
    this.add(symbol(icon, 38, 32, 35, this.theme.accent));
    this.text(title, 91, 61, 32);
  }

  async svg(title) {
    const { width, height, theme } = this;
    const glyphs = [...this.chars].sort().join('');
    if (!subsets.has(glyphs)) {
      const bytes = await subsetFont(font, glyphs, {
        targetFormat: 'woff2', noHinting: true, keepFeatures: [], noLayoutClosure: true,
      });
      subsets.set(glyphs, bytes.toString('base64'));
    }
    const outline = rect(1, 1, width - 2, height - 2, theme.card, 22, ` stroke="${theme.border}" stroke-width="2"`);
    return `<svg id="still" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
<title>${escape(title)}</title>
<style>
@font-face{font-family:"JetBrains Mono";font-weight:600;src:url(data:font/woff2;base64,${subsets.get(glyphs)}) format("woff2")}
text{font-family:"JetBrains Mono",monospace;font-weight:600;font-variant-ligatures:none}
svg{--ink:${theme.accent};--glow:${theme.glow}}
${animation}
</style>
${outline}
${this.items.join('\n')}
</svg>\n`;
  }
}
