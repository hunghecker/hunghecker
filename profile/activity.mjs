import { readFile } from 'node:fs/promises';
import { Canvas, mix, motion, rect, square } from './svg.mjs';

function sampleData() {
  // This fixture is used only in a fresh, offline checkout. Never write it to the cache.
  const calendar = Array.from({ length: 365 }, (_, i) => ({
    date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10),
    count: i % 11 < 6 ? (i * 19) % 7 : 0,
  }));
  const commits = calendar.reduce((sum, day) => sum + day.count, 0) - 30;
  return {
    sample: true, calendar, asOf: calendar.at(-1).date,
    commits, pullRequests: 21, issues: 9, stars: 31, repos: 13, followers: 7,
    languages: ['TypeScript', 'JavaScript', 'CSS', 'HTML', 'Python'].map((name, i) => ({
      name, size: [46, 21, 16, 11, 6][i],
    })),
  };
}

export async function loadActivity(username) {
  try {
    const data = JSON.parse(await readFile(new URL('./data/github.json', import.meta.url), 'utf8'));
    if (data.username !== username) return sampleData();
    if (!data.calendar?.length || !Array.isArray(data.languages) ||
        !['commits', 'pullRequests', 'issues', 'stars', 'repos', 'followers']
          .every(key => Number.isSafeInteger(data[key]) && data[key] >= 0)) {
      throw new Error('Incomplete activity snapshot. Run npm run fetch to refresh it.');
    }
    return data;
  } catch (error) {
    if (error.code === 'ENOENT') return sampleData();
    throw error;
  }
}

const countLabel = n => n.toLocaleString('en-US');
const dateLabel = date => new Date(date).toLocaleDateString('en-US', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function sampleLabel(canvas, data) {
  if (data.sample) {
    canvas.text('Sample data', canvas.width - 36, 58, 21, canvas.theme.accent, { anchor: 'end' });
  }
}

export function stats(theme, data) {
  const c = new Canvas(theme, 630, 410);
  const metrics = [
    ['Commits', data.commits], ['PRs', data.pullRequests], ['Issues', data.issues],
    ['Stars', data.stars], ['Repos', data.repos],
  ];
  c.heading('stats', 'GitHub stats');
  const followers = countLabel(data.followers) + (data.followers === 1 ? ' follower' : ' followers');
  if (!data.sample) c.text(followers, 591, 59, 21, theme.secondary, { anchor: 'end', max: 214 });
  sampleLabel(c, data);
  const top = Math.log1p(Math.max(1, ...metrics.map(([, value]) => value)));
  metrics.forEach(([label, value], i) => {
    const x = 89 + 113 * i;
    const rows = value === 0 ? 0 : Math.max(1, Math.round(9 * Math.log1p(value) / top));
    for (let row = 0; row < 9; row++) {
      for (let block = 0; block < 3; block++) {
        const left = x - 34 + block * 24;
        const y = 315 - row * 23;
        const color = mix(theme.squares[2], theme.accent, Math.min(1, (row + 1) / Math.max(3, rows)));
        if (row < rows) {
          c.add(square(left, y, 20, color, i * 110 + row * 72 + block * 32, 'drop'));
        } else if (row > rows + 1) {
          c.add(square(left, y, 20, theme.empty));
        }
      }
    }
    c.text(countLabel(value), x, 321 - rows * 23, 34, theme.text, {
      anchor: 'middle', delay: i * 110 + rows * 72 + 140, max: 106,
    });
    c.text(label, x, 378, 22, theme.secondary, { anchor: 'middle' });
  });
  const alt = metrics.map(([label, value]) => `${value} ${label.toLowerCase()}`).join(', ');
  return { id: 'stats', canvas: c, alt: `GitHub stats: ${alt}, ${followers}. Commits, PRs and issues cover the past year.` };
}

// Largest remainders make the displayed percentages and the 100 tiles agree.
export function shares(languages) {
  const sorted = languages.filter(item => item.size > 0).sort((a, b) => b.size - a.size);
  const total = sorted.reduce((sum, item) => sum + item.size, 0);
  const groups = sorted.slice(0, 6);
  if (sorted.length > 6) {
    groups[5] = { name: 'Other', size: sorted.slice(5).reduce((sum, item) => sum + item.size, 0) };
  }
  const parts = groups.map(({ name, size }) => {
    const value = 100 * size / total;
    return { name, percent: Math.floor(value), remainder: value % 1 };
  });
  const left = 100 - parts.reduce((sum, part) => sum + part.percent, 0);
  const ranked = [...parts].sort((a, b) => b.remainder - a.remainder);
  for (const part of ranked.slice(0, left)) part.percent++;
  return parts;
}

export function languages(theme, data) {
  const c = new Canvas(theme, 630, 410);
  c.heading('code', 'Languages');
  sampleLabel(c, data);
  const parts = shares(data.languages);
  const colors = [theme.squares[3], theme.squares[2], theme.squares[4],
    theme.squares[1], mix(theme.text, theme.squares[3], 0.34), theme.secondary];
  const tiles = parts.flatMap((part, i) => Array(part.percent).fill(colors[i]));
  for (let n = 0; n < 100; n++) {
    c.add(square(39 + (n % 10) * 27, 104 + Math.floor(n / 10) * 27, 23, tiles[n] ?? theme.empty, n * 13));
  }
  if (!parts.length) c.text('No language data', 349, 243, 22, theme.secondary);
  parts.forEach(({ name, percent }, i) => {
    const y = 246 + (i - (parts.length - 1) / 2) * 46;
    c.add(square(342, y - 17, 18, colors[i], i * 100));
    c.text(name, 374, y, 21, theme.text, { max: 159, delay: i * 100 });
    c.text(`${percent}%`, 592, y, 21, theme.secondary, { anchor: 'end', delay: i * 100 });
  });
  const percentages = parts.map(p => `${p.name} ${p.percent}%`).join(', ');
  return { id: 'languages', canvas: c, alt: `Languages by bytes in original public repos: ${percentages || 'no data'}` };
}

export function streaks(calendar) {
  let run = [];
  let longest = [];
  let total = 0;
  for (const day of calendar) {
    total += day.count;
    if (!day.count) {
      if (run.length > longest.length) longest = run;
      run = [];
    } else {
      run.push(day);
    }
  }
  if (run.length > longest.length) longest = run;
  return { total, current: run, longest };
}

function range(days) {
  const first = days[0].date;
  const last = days.at(-1).date;
  if (first === last) return dateLabel(first);
  const start = first.slice(0, 4) === last.slice(0, 4) ? dateLabel(first).split(',')[0] : dateLabel(first);
  return start + ' - ' + dateLabel(last);
}

export function streak(theme, data) {
  const c = new Canvas(theme, 1280, 366);
  const days = data.calendar;
  const { total, current, longest } = streaks(days);
  c.heading('calendar', 'Contributions');
  const offset = new Date(days[0].date).getUTCDay();
  const weeks = Math.ceil((days.length + offset) / 7);
  const step = 788 / weeks;
  const x = 99;
  const y = 150;
  const peak = Math.max(1, ...days.map(day => day.count));
  for (let index = 0; index < days.length; index++) {
    const { date, count } = days[index];
    const day = index + offset;
    const week = Math.floor(day / 7);
    const left = x + week * step;
    const top = y + (day % 7) * step;
    if (date.endsWith('-01') && weeks - week >= 3) {
      const month = new Date(date).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
      c.text(month, left, y - 18, 18, theme.secondary);
    }
    const level = count ? Math.max(1, Math.ceil(4 * Math.sqrt(count / peak))) : 0;
    const size = step - 2.4;
    c.add(square(left, top, size, theme.squares[level], week * 16 + day % 7 * 23));
    const streakDay = longest.indexOf(days[index]);
    if (streakDay >= 0) {
      const delay = 1500 + streakDay * Math.min(120, 1400 / longest.length);
      c.add(rect(left, top, size, size, theme.accent, 2,
        ` opacity="0" stroke="${theme.text}" stroke-width="1.5"${motion('spark', delay)}`));
    }
  }
  for (const [row, name] of [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']]) {
    c.text(name, 39, y + step * row + 13, 18, theme.secondary);
  }
  c.text(range(days), 39, 319, 20, theme.secondary);
  c.text('Less', 646, 318, 18, theme.secondary);
  theme.squares.forEach((fill, i) => c.add(square(710 + 23 * i, 302, 17, fill, i * 80)));
  c.text('More', 840, 318, 18, theme.secondary);
  c.add(rect(923, 36, 2, 294, theme.border));
  const summaries = [
    [countLabel(total), 'Total', range(days)],
    [current.length, 'Current streak', current.length ? range(current) : 'As of ' + dateLabel(data.asOf)],
    [longest.length, 'Longest streak', longest.length ? range(longest) : 'No active days'],
  ];
  summaries.forEach(([value, label, period], i) => {
    const baseline = 78 + 99 * i;
    c.text(value, 958, baseline, 38, theme.accent, { delay: 350 + i * 170, max: 85 });
    c.text(label, 1055, baseline - 2, 21, theme.text, { max: 197 });
    c.text(period, 958, baseline + 33, 18, theme.secondary, { max: 286 });
  });
  if (data.sample) c.text('Sample data', 883, 60, 21, theme.accent, { anchor: 'end' });
  const alt = `${total} contributions, ${range(days)}. Current streak: ${current.length} days. Longest: ${longest.length} days`;
  return { id: 'streak', canvas: c, alt: longest.length ? alt + ', ' + range(longest) : alt };
}
