import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { Canvas, escape, letters, logo, mix, motion, rect, square, symbol } from './svg.mjs';
import { languages, loadActivity, stats, streak } from './activity.mjs';

const config = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
const activity = await loadActivity(config.username);
const output = new URL('./cards/', import.meta.url);
const full = 1280;
const half = 630;
await mkdir(output, { recursive: true });

async function portrait({ path, crop, outline }) {
  const source = new URL(path, import.meta.url);
  let image = sharp(fileURLToPath(source)).autoOrient();
  if (crop) {
    const [left, top, width] = crop;
    image = image.extract({ left, top, width, height: width });
  }
  const { data, info } = await image.resize(40, 40, { fit: 'cover', position: 'centre' })
    .sharpen({ sigma: 0.8, m1: 2, m2: 2, x1: 3, y2: 95, y3: 95 })
    .toColourspace('b-w').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  // A tight silhouette removes the cloud background in the supplied GitHub avatar.
  // For a plain photo without an outline, remove the flat region touching the edges.
  const result = Array.from({ length: 1600 }, (_, i) => {
    const x = (i % 40 + 0.5) / 40;
    const y = (Math.floor(i / 40) + 0.5) / 40;
    const offset = i * info.channels;
    if (info.channels % 2 === 0 && data[offset + info.channels - 1] < 100) return null;
    if (outline && crop) {
      let inside = false;
      const px = x * crop[2];
      const py = y * crop[2];
      for (let j = 0; j < outline.length; j++) {
        const [ax, ay] = outline[j];
        const [bx, by] = outline[(j + 1) % outline.length];
        if ((ay > py) !== (by > py) && px < ax + (bx - ax) * (py - ay) / (by - ay)) inside = !inside;
      }
      if (!inside) return null;
    }
    return data[offset];
  });
  if (!outline) {
    const edges = result.map((_, i) => i).filter(i => i < 40 || i >= 1560 || i % 40 === 0 || i % 40 === 39);
    const corners = [0, 39, 1560, 1599].map(i => result[i]).filter(n => n !== null).sort((a, b) => a - b);
    const bg = corners[Math.floor(corners.length / 2)];
    while (edges.length) {
      const i = edges.pop();
      if (result[i] == null || !Number.isFinite(bg) || Math.abs(result[i] - bg) > 18) continue;
      result[i] = null;
      edges.push(i - 40, i + 40);
      if (i % 40 > 0) edges.push(i - 1);
      if (i % 40 < 39) edges.push(i + 1);
    }
  }
  return result;
}

const face = await portrait(config.photo);

// The seed is fixed: identical data should not generate a daily diff.
function noise(x, y) {
  const value = Math.sin(37.17 * x + 71.73 * y + 12.27) * 23745.438;
  return value - Math.floor(value);
}

function header(theme) {
  const c = new Canvas(theme, full, 420);
  const shades = Array.from({ length: 7 }, (_, i) =>
    mix(theme.squares[4], theme.squares[1], i / 6));
  if (theme.dark) shades.reverse();

  const step = 8.55;
  face.forEach((light, i) => {
    const x = i % 40;
    const y = Math.floor(i / 40);
    const level = Math.round(Math.min(1, Math.max(0, (light - 40) / 169)) * 6);
    const fill = light === null ? theme.empty : shades[level];
    c.add(square(40 + x * step, 40 + y * step, 7.4, fill, (x + y) * 11 + noise(x, y) * 95));
  });
  for (const x of [27, 393]) {
    for (const y of [27, 393]) {
      c.add(rect(x === 27 ? x : x - 18, y, 22, 4, theme.accent),
        rect(x, y === 27 ? y : y - 18, 4, 22, theme.accent));
    }
  }

  c.add(logo('github', 435, 46, 32, theme.text));
  c.text('@' + config.username, 482, 71, 25, theme.text, { max: 600, delay: 140 });
  theme.squares.forEach((color, i) => c.add(square(1110 + i * 27, 50, 21, color, 140 + 70 * i)));

  const name = letters(config.name);
  const columns = name.length + 4;
  const pitch = Math.min(814 / columns, 15.7);
  const height = 11 * pitch;
  const originY = 186 - height / 2;
  for (let col = 0; col < columns; col++) {
    for (let row = 0; row < 11; row++) {
      const strength = noise(col, row);
      const background = strength > 0.89 ? theme.squares[1]
        : strength > 0.52 ? mix(theme.empty, theme.squares[1], 0.37) : theme.empty;
      const x = 431 + col * pitch;
      const y = originY + row * pitch;
      c.add(square(x, y, pitch * 0.855, background, strength * 330));
      if (name[col - 2]?.[row - 2]) {
        c.add(square(x, y, pitch * 0.855, theme.accent, 420 + col * 22 + row * 9, 'sweep'));
      }
    }
  }
  c.add(symbol('prompt', 431, 297, 38, theme.accent));
  c.text(config.role, 483, 326, 33, theme.text, { delay: 330, max: 754 });
  c.add(symbol('pin', 432, 352, 34, theme.accent));
  c.text(config.location, 483, 376, 24, theme.secondary, { spacing: 1.15, delay: 460, max: 715 });
  return { id: 'header', canvas: c, alt: `${config.name} (@${config.username}) — ${config.role} · ${config.location}` };
}

function about(theme) {
  const c = new Canvas(theme, full, 124 + config.about.length * 57);
  c.heading('branch', 'git log --graph');
  c.add(rect(39, 88, 1202, 2, theme.border));
  const nodeX = 57;
  c.add(rect(nodeX - 2, 131, 4, (config.about.length - 1) * 57, theme.squares[2], 1, motion('trace')));
  config.about.forEach(({ message, date }, i) => {
    const y = 132 + 57 * i;
    const delay = i * 240;
    const hash = createHash('sha1').update(message).digest('hex').slice(0, 7);
    c.add(square(nodeX - 10, y - 10, 20, theme.accent, delay));
    if (i) c.add(square(nodeX - 5, y - 5, 10, theme.card, delay));
    c.text(hash, 96, y + 8, 24, theme.strong, { delay });
    if (!i) c.text('(HEAD -> main)', 235, y + 8, 22, theme.accent, { delay: delay + 60 });
    const left = i ? 235 : 440;
    c.text(message, left, y + 8, 24, theme.text, { delay: delay + 90, max: 1068 - left });
    c.text(date, 1234, y + 8, 22, theme.secondary, { anchor: 'end', delay: delay + 130, max: 148 });
  });
  return { id: 'about', canvas: c, alt: 'About. ' + config.about.map(item => item.date + ': ' + item.message).join('. ') };
}

function stack(theme) {
  if (config.stack.length > 16) throw new Error('The stack holds up to 16 tools.');
  const c = new Canvas(theme, full, 124 + 152 * Math.ceil(config.stack.length / 8));
  c.heading('stack', 'Tech stack');
  config.stack.forEach(({ name, icon }, i) => {
    const x = 39 + (i % 8) * 152;
    const y = 97 + Math.floor(i / 8) * 152;
    c.add(`<g${motion('flip', i * 74)}>`,
      rect(x, y, 138, 138, mix(theme.card, theme.empty, 0.54), 14, ` stroke="${theme.border}" stroke-width="1.6"`),
      logo(icon, x + 43, y + 25, 52, theme.strong));
    c.text(name, x + 69, y + 111, 20, theme.text, { anchor: 'middle', max: 121 });
    c.add('</g>');
  });
  return { id: 'stack', canvas: c, alt: 'Stack: ' + config.stack.map(item => item.name).join(', ') };
}

function projectHeading(theme) {
  const c = new Canvas(theme, full, 98);
  c.heading('folder', 'Projects');
  for (let col = 0; col < 21; col++) {
    for (let row = 0; row < 3; row++) {
      const level = Math.round(4 * noise(col, row) * col / 20);
      c.add(square(932 + col * 15, 28 + row * 15, 11.5, theme.squares[level], col * 43 + row * 52));
    }
  }
  return { id: 'projects', canvas: c, alt: 'Projects' };
}

function wrap(text, limit) {
  const lines = [];
  for (const word of text.split(/\s+/)) {
    if (!lines.length || lines.at(-1).length + 1 + word.length > limit) lines.push(word);
    else lines[lines.length - 1] += ' ' + word;
  }
  return lines;
}

function project(theme, item, i) {
  const { name, url, description, language, tags, icon } = item;
  const c = new Canvas(theme, half, 275);
  c.add(symbol(icon, 35, 31, 42, theme.accent), symbol('arrow', 558, 29, 37, theme.secondary));
  c.text(name, 96, 62, 32, theme.text, { max: 441, delay: 100 });
  const lines = wrap(description, 41);
  if (lines.length > 3) throw new Error(`Shorten the description of ${name} to three lines.`);
  lines.forEach((line, index) => c.text(line, 36, 114 + index * 31, 22, theme.secondary, {
    delay: 250 + 90 * index, max: 555,
  }));
  c.add(square(38, 218, 16, theme.accent, 350));
  c.text(language, 66, 233, 20, theme.text, { max: 156, delay: 420 });
  let x = 594;
  for (let index = tags.length - 1; index >= 0; index--) {
    const width = tags[index].length * 11.4 + 30;
    x -= width;
    if (x < 230) throw new Error(`Shorten the tags of ${name} to fit.`);
    c.add(`<g${motion('rise', 520 + index * 120)}>`, rect(x, 205, width, 40, theme.empty, 8));
    c.text(tags[index], x + width / 2, 232, 19, theme.strong, { anchor: 'middle' });
    c.add('</g>');
    x -= 12;
  }
  return { id: `project-${i + 1}`, canvas: c, href: url, alt: `${name} — ${description} ${[language, ...tags].join(', ')}` };
}

function button(theme, link, i) {
  const c = new Canvas(theme, 300, 96);
  const fontSize = Math.min(25, 172 / link.name.length / 0.6);
  const x = (300 - 55 - link.name.length * fontSize * 0.6) / 2;
  c.add(`<g${motion('flip', i * 110)}>`, logo(link.icon, x, 29, 38, theme.strong));
  c.text(link.name, x + 55, 57, fontSize);
  c.add('</g>');
  return { id: `link-${i + 1}`, canvas: c, href: link.url, alt: link.name + ' — ' + link.url.replace(/^mailto:/, '') };
}

function footer(theme) {
  const c = new Canvas(theme, full, 110);
  c.add(symbol('prompt', 35, 34, 42, theme.accent));
  c.text(config.footer.command, 96, 64, 24, theme.text, { max: 310 });
  for (let i = 0; i < 25; i++) {
    const x = 437 + i * 18;
    c.add(square(x, 48, 14, theme.empty), square(x, 48, 14, theme.accent, 65 * i, 'fill'));
  }
  c.add(symbol('check', 905, 40, 30, theme.accent, 1520));
  c.text(config.footer.status, 1241, 63, 22, theme.secondary, { anchor: 'end', max: 292, delay: 1750 });
  return { id: 'footer', canvas: c, alt: config.footer.command + ' — ' + config.footer.status };
}

function draw(mode) {
  const colors = config.themes[mode];
  const dark = mode === 'dark';
  const theme = {
    ...colors, dark, empty: colors.squares[0], accent: colors.squares[dark ? 4 : 3],
    strong: colors.squares[4], glow: dark ? colors.text : colors.squares[2],
  };
  const dataCards = [stats(theme, activity), languages(theme, activity), streak(theme, activity)];
  if (activity.sample) {
    for (const card of dataCards) card.alt = 'Sample data. ' + card.alt;
  }
  const projects = config.projects.map((item, index) => project(theme, item, index));
  if (projects.length !== 4 || config.links.length !== 4) throw new Error('Provide four projects and four links.');
  return [
    [header(theme)], [about(theme)], [stack(theme)], dataCards.slice(0, 2), [dataCards[2]],
    [projectHeading(theme)], projects.slice(0, 2), projects.slice(2),
    config.links.map((link, index) => button(theme, link, index)), [footer(theme)],
  ];
}

function picture({ id, alt, href }, width) {
  const base = 'profile/cards/' + id;
  const image = [
    '<picture>',
    `<source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="${base}-dark.svg#still">`,
    `<source media="(prefers-reduced-motion: reduce)" srcset="${base}-light.svg#still">`,
    `<source media="(prefers-color-scheme: dark)" srcset="${base}-dark.svg">`,
    `<img src="${base}-light.svg" width="${width}%" alt="${escape(alt)}">`,
    '</picture>',
  ].join('');
  if (!href) return image;
  if (!/^(https:\/\/|mailto:)/.test(href)) throw new Error(`Unsupported link in ${id}`);
  return `<a href="${escape(href)}">${image}</a>`;
}

const rows = draw('light');
for (const [mode, layout] of [['light', rows], ['dark', draw('dark')]]) {
  for (const { id, alt, canvas } of layout.flat()) {
    const svg = await canvas.svg(alt);
    await writeFile(new URL(`${id}-${mode}.svg`, output), svg);
  }
}

const readme = rows.map(row => {
  const width = { 1: 100, 2: 49, 4: 23 }[row.length];
  const divider = row.length === 4 ? '&nbsp;&nbsp;' : ' ';
  return `<p align="center">\n  ${row.map(card => picture(card, width)).join(divider)}\n</p>`;
}).join('\n\n');
await writeFile(new URL('../README.md', import.meta.url), readme + '\n');
console.log(`Rendered ${rows.flat().length * 2} SVGs using ${activity.sample ? 'sample data' : 'GitHub data through ' + activity.asOf}.`);
