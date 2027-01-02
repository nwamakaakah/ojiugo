// The logo's eye in the corner of a sound video: it watches the bird and moves with every note.
// On a note its 12 strokes lift off the circle and the rings swing apart, quickly for a sharp note and slowly for a soft one,
// then everything settles back into the logo. When the bird is quiet it looks around and blinks.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage, Path2D, type SKRSContext2D as Ctx } from '@napi-rs/canvas';

/** the eye's middle and size in the video, and the patch of picture it is drawn on */
const AT = { x: 862, y: 272, size: 7 };
export const PATCH = { x: 646, y: 46, w: 434, h: 452 };
const PALE = '#fdfaf1', INK = '#2c261f', HIGH = '#f0bd2c', LOW = '#d9772b';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (v: number) => { const c = clamp(v); return c * c * c * (c * (6 * c - 15) + 10); };
/** the same "random" number every time, so a video only changes when something in it does */
const chance = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/* ---------- listening ---------- */

export const RATE = 22050;
/** where most birds sing, in Hz; a recording can set its own with `pitch` */
export const PITCH = '1500-5000';
interface Heard { t: number; end: number; db: number; loud: number; hz: number; attack: number }

/** the start of every note, to about 5 thousandths of a second */
export function findNotes(sound: Float32Array, pitch = PITCH): Heard[] {
  const [lo, hi] = pitch.split('-').map(Number), HOP = 110, M = 256, dt = HOP / RATE;
  const bins: { hz: number; cos: Float32Array; sin: Float32Array }[] = [];
  for (let k = Math.ceil(lo * M / RATE); k <= hi * M / RATE; k++) {
    const wave = (f: (v: number) => number) => Float32Array.from({ length: M }, (_, j) => f(2 * Math.PI * k * j / M) * (0.5 - 0.5 * Math.cos(2 * Math.PI * j / M)));
    bins.push({ hz: k * RATE / M, cos: wave(Math.cos), sin: wave(Math.sin) });
  }
  const db: number[] = [], hz: number[] = [];
  for (let i = 0; i * HOP < sound.length; i++) {
    const from = i * HOP - M / 2;
    let sum = 0, best = 0, bestHz = lo;
    for (const b of bins) {
      let re = 0, im = 0;
      for (let j = 0; j < M; j++) { const v = sound[from + j] || 0; re += v * b.cos[j]; im += v * b.sin[j]; }
      const power = re * re + im * im;
      sum += power;
      if (power > best) { best = power; bestHz = b.hz; }
    }
    db.push(10 * Math.log10(sum + 1e-9)); hz.push(bestHz);
  }
  const level = db.map((v, i) => ((db[i - 1] ?? v) + 2 * v + (db[i + 1] ?? v)) / 4);
  const sorted = [...level].sort((a, b) => a - b);
  const floor = sorted[Math.floor(level.length * 0.4)], top = sorted[Math.floor(level.length * 0.998)];
  // a faint recording has less room between the bird and the background, so smaller rises count
  const rise = Math.min(5, (top - floor) * 0.32), need = Math.max(floor + Math.min(9, (top - floor) * 0.5), top - 26);
  const notes: Heard[] = [];
  let dip = 0, peak = -1;
  for (let i = 1; i < level.length; i++) {
    if (peak < 0) {
      if (level[i] < level[dip]) dip = i;
      else if (level[i] > level[dip] + rise && level[i] > need) peak = i;
    } else if (level[i] > level[peak]) peak = i;
    else if (level[i] < level[peak] - rise || i - peak > 40) {
      const loudest = level[peak], onset = Math.max(mix(level[dip], loudest, 0.45), loudest - 12);
      let start = peak, end = peak;
      while (start > dip && level[start] > onset) start--;
      while (end < level.length && level[end] > loudest - 10) end++;
      let full = start;
      while (full < peak && level[full] < loudest - 3) full++;
      const t = start * dt, last = notes.at(-1);   // (the file's first moment always looks like a rise, so it isn't a note)
      const echo = last && (t - last.t <= 0.07 || (t - last.t < 0.5 && loudest < last.db - 14));
      if (!echo && t > 0.05) notes.push({ t, end: end * dt, db: loudest, loud: clamp(1 - (top - loudest) / 30, 0.35), hz: hz[peak], attack: (full - start) * dt });
      dip = i; peak = -1;
    }
  }
  return notes;
}

/* ---------- the logo ---------- */

interface Stroke { x: number; y: number; dx: number; dy: number; color: string; width: number; angle: number }
const OX = 23.054, OY = 19.45;   // the pupil, in the logo's own units
function readLogo() {
  const svg = fs.readFileSync(path.join(process.cwd(), 'public/illustrations/logo-nav.svg'), 'utf8');
  const rings: { path: Path2D; color: string; width: number }[] = [], strokes: Stroke[] = [];
  for (const [, tag] of svg.matchAll(/<path ([^>]*)\/>/g)) {
    const attr = (name: string) => new RegExp(`(?:^|\\s)${name}="([^"]+)"`).exec(tag)?.[1];
    const d = attr('d')!, color = attr('stroke'), width = Number(attr('stroke-width'));
    if (!color) continue;   // the pupil and its glint, drawn below
    if (/z$/i.test(d)) { rings.push({ path: new Path2D(d), color, width }); continue; }
    let cmd = '', first = false, x = 0, y = 0, nums: number[] = [];
    for (const [, letter, num] of d.matchAll(/([mMlL])|(-?(?:\d+\.\d+|\.\d+|\d+))/g)) {
      if (letter) { cmd = letter; first = true; continue; }
      nums.push(Number(num));
      if (nums.length < 2) continue;
      const abs = cmd === 'M' || cmd === 'L', nx = abs ? nums[0] : x + nums[0], ny = abs ? nums[1] : y + nums[1];
      if (!(first && /m/i.test(cmd))) strokes.push({ x, y, dx: nx - x, dy: ny - y, color, width, angle: Math.atan2(y - OY, x - OX) });
      first = false; x = nx; y = ny; nums = [];
    }
  }
  if (rings.length !== 5 || strokes.length !== 12) throw new Error(`sound videos: expected 5 rings and 12 strokes in logo-nav.svg, found ${rings.length} and ${strokes.length}`);
  return { rings, strokes };
}

/* ---------- moving ---------- */

interface Note extends Heard { sharp: number; up: number; down: number; speed: number; fade: number; rise: number; high: number; way: number; free: number; fresh: boolean }

/** how each note should move the eye */
function plan(heard: Heard[]): Note[] {
  // sharp: starts fast and is short; half on its own and half against the other notes in the recording
  const raw = heard.map((n) => 0.5 * clamp(1 - (n.attack - 0.005) / 0.045) + 0.5 * clamp(1 - (n.end - n.t - 0.03) / 0.15));
  const ranked = [...raw].sort((a, b) => a - b), middle = [...heard].sort((a, b) => a.hz - b.hz)[heard.length >> 1]?.hz ?? 1;
  return heard.map((n, i) => {
    const gap = (heard[i + 1]?.t ?? 99) - n.t, before = i ? n.t - heard[i - 1].t : 99, length = clamp(n.end - n.t, 0.04, 0.5);
    const rank = heard.length > 1 ? (ranked.indexOf(raw[i]) + ranked.lastIndexOf(raw[i])) / 2 / (heard.length - 1) : 0.5;
    const sharp = 0.5 * raw[i] + 0.5 * rank;
    return {
      ...n, sharp,
      up: clamp(Math.min(gap, before) * 0.95, 0.07, mix(0.27, 0.075, sharp)),
      down: clamp(Math.min(mix(0.5 + 1.9 * length, 0.2, sharp), Math.max(gap * mix(1, 0.8, sharp), 0.12)), 0.12, 1.2),
      speed: mix(4.6, 13, sharp), fade: mix(1.5, 5, sharp), rise: mix(0.34, 0.12, sharp),
      high: clamp(Math.log2(n.hz / middle) * 1.6, -1, 1), way: i % 2 ? -1 : 1, free: clamp(before / 0.45, 0.18, 1), fresh: before > 0.6,
    };
  });
}
/** a soft swell that grows fastest just as the note is heard */
const swell = (n: Note, t: number) => { const d = t - n.t - 0.015 + n.up / 2; return d <= 0 ? 0 : n.loud * ease(d / n.up) * (1 - ease((d - n.up * 0.9) / n.down)); };
const swellAll = (notes: Note[], t: number) => 1 - notes.reduce((p, n) => p * (1 - 0.92 * swell(n, t)), 1);
/** the swing after a note, back and forth until it settles */
const sway = (n: Note, t: number, speed = 1) => { const d = t - n.t + 0.12 * n.rise + 0.01; return d <= 0 ? 0 : n.loud * n.free * n.way * Math.sin(n.speed * speed * d) * Math.exp(-n.fade * d) * ease(d / n.rise); };

/** draws the eye over `background` (the patch of the card behind it) for any moment of the recording; `bird` is where the bird is in the video */
export async function eyeOn(background: Buffer, heard: Heard[], seconds: number, bird: { x: number; y: number }) {
  const { rings, strokes } = readLogo(), notes = plan(heard), behind = await loadImage(background);
  const canvas = createCanvas(PATCH.w, PATCH.h), c = canvas.getContext('2d');
  const face = Math.atan2(bird.y - AT.y, bird.x - AT.x), bx = Math.cos(face), by = Math.sin(face);
  const ripples = notes.reduce<Note[]>((all, n) => { if (!all.length || n.t - all.at(-1)!.t > 0.28) all.push(n); return all; }, []);

  // where it looks: at the bird as it starts to sing, and slowly around when it's quiet
  const looks = [{ t: -1, x: 0, y: 0, takes: 0.45 }], blinks: number[] = [], places = [[0, 0], [-0.7, -0.2], [bx * 0.8, by * 0.8], [0.55, 0.1], [0, 0], [0.1, -0.55]];
  let free = 0, lastBlink = -9;
  for (const { t, n } of [...notes.map((n) => ({ t: n.t, n: n as Note | undefined })), { t: seconds + 1, n: undefined }]) {
    const quiet = t - free > 1.1;
    if (quiet) {
      let q = free + 0.7, i = Math.round(free * 7);
      looks.push({ t: q, x: 0, y: 0, takes: 0.45 });
      for (q += 0.7; q < t - 0.6;) {
        const k = chance(q * 9.1 + i++);
        if (q - lastBlink > 2.3) { blinks.push(q); lastBlink = q; } else { const [x, y] = places[Math.floor(k * places.length)]; looks.push({ t: q, x, y, takes: 0.45 }); }
        q += 0.9 + k * 0.9;
      }
    }
    if (n) { if (n.fresh || quiet) looks.push({ t: t - mix(0.19, 0.06, n.sharp), x: bx, y: by, takes: mix(0.5, 0.15, n.sharp) }); free = n.end; }
  }
  const look = (t: number) => {
    let x = 0, y = 0;
    for (const l of looks) { const q = ease((t - l.t) / l.takes); if (q <= 0) break; x += (l.x - x) * q; y += (l.y - y) * q; }
    return [x, y];
  };
  const blink = (t: number) => blinks.reduce((m, b) => { const d = t - b; return d > -0.12 && d < 0.22 ? Math.max(m, d < 0 ? ease(1 + d / 0.12) : ease(1 - d / 0.22)) : m; }, 0);
  const about = (c: Ctx, zx: number, zy: number, turn = 0) => { c.translate(OX, OY); c.rotate(turn); c.scale(zx, zy); c.translate(-OX, -OY); };
  const edged = (draw: (extra: number, color?: string) => void) => { draw(0.7, PALE); draw(0); };   // a thin pale edge under every line, so it shows on dark photos

  return (t: number): Buffer => {
    const on = notes.filter((n) => t > n.t - 0.35 && t < n.t + 3), open = swellAll(on, t), shut = blink(t), [gx, gy] = look(t), breath = Math.sin(t * 1.9);
    const tilt = clamp(on.reduce((s, n) => s + sway(n, t, 0.95), 0), -1, 1), tall = clamp(on.reduce((s, n) => s + swell(n, t) * n.high, 0), -1, 1);
    const zx = 1 + 0.13 * open - 0.035 * tall + 0.012 * breath, zy = (1 + 0.21 * open + 0.05 * tall + 0.018 * breath) * (1 - 0.14 * shut);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(behind, 0, 0);
    c.translate(AT.x - PATCH.x, AT.y - PATCH.y); c.scale(AT.size, AT.size); c.translate(-OX, -OY);
    c.lineCap = 'round'; c.lineJoin = 'round';

    // rings that travel out from a note
    ripples.forEach((n, i) => {
      const d = (t - n.t) / mix(1.6, 0.6, n.sharp);
      if (d < 0 || d > 1) return;
      const far = 1 - (1 - d) ** 2, z = 1.04 + far * 0.95 * (0.5 + 0.5 * n.loud);
      c.save(); about(c, z, z, far * 0.25 * (i % 2 ? 1 : -1));
      c.globalAlpha = (1 - d) ** 1.5 * 0.85 * ease(d * 7); c.strokeStyle = n.high > 0 ? HIGH : LOW; c.lineWidth = (0.5 + 1.3 * n.loud) * (1 - d * 0.7) / z;
      c.stroke(rings[i % 5].path); c.restore();
    });

    c.translate(gx * 0.7, gy * 0.7 - 1.1 * open); about(c, 1, 1, tilt * 0.13 + 0.012 * Math.sin(t * 1.1));
    // the strokes never change length: they lift off the circle, lean like grass in wind, and glide back. The bird's side goes first.
    const placed = strokes.map((k) => {
      const from = Math.atan2(Math.sin(k.angle - face), Math.cos(k.angle - face)), late = Math.abs(from) / Math.PI * 0.13 - 0.03;
      const a = Math.atan2(k.dy, k.dx), lean = clamp((from >= 0 ? 0.5 : -0.5) * on.reduce((s, n) => s + sway(n, t - late * mix(1.5, 0.35, n.sharp)) * mix(1, 0.85, n.sharp), 0), -0.7, 0.7) + 0.07 * Math.sin(t * 1.6 - k.angle * 2);
      const lift = 5.6 * swellAll(on, t - late) * (1 + 0.25 * Math.sin(k.angle * 3 + t * 1.3)) - 0.5 * shut + 0.3 * Math.sin(t * 1.9 - k.angle);
      return { k, x: OX + (k.x - OX) * zx + Math.cos(a + lean * 0.25) * lift, y: OY + (k.y - OY) * zy + Math.sin(a + lean * 0.25) * lift, a: a + lean * 0.15, b: a + lean, half: Math.hypot(k.dx, k.dy) / 2 };
    });
    edged((extra, color) => placed.forEach(({ k, x, y, a, b, half }) => {
      const mx = x + Math.cos(a) * half, my = y + Math.sin(a) * half;
      c.strokeStyle = color ?? k.color; c.lineWidth = k.width + extra;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(mx, my, mx + Math.cos(b) * half, my + Math.sin(b) * half); c.stroke();
    }));

    about(c, zx, zy);
    const turns = rings.map((_, i) => clamp(0.03 * Math.sin(t * (0.8 + i * 0.17) + i * 2) + on.reduce((s, n) => s + sway(n, t - i * 0.012, 0.8 + i * 0.06), 0) * (i % 2 ? 1 : -1) * (0.24 + 0.07 * i), -0.5, 0.5));
    edged((extra, color) => rings.forEach((r, i) => {
      const z = 1 + (i - 1.5) * 0.04 * open;
      c.save(); about(c, z, z, turns[i]); c.strokeStyle = color ?? r.color; c.lineWidth = r.width + extra; c.stroke(r.path); c.restore();
    }));

    const dot = (x: number, y: number, r: number, color: string) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    const pupil = 4.323 * (1 + 0.32 * open + 0.02 * breath);
    c.translate(OX + gx * 3.4, OY + gy * 2.3); c.scale(1 + 0.1 * shut, 1 - 0.94 * shut);
    dot(0, 0, pupil + 0.45, PALE); dot(0, 0, pupil, INK); dot(pupil * 0.333, -pupil * 0.333, pupil * 0.2915, PALE);
    return canvas.data();
  };
}
