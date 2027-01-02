// A recording as a video, for sharing on WhatsApp, Instagram, X…: the bird's cover photo, its name,
// how many times I've seen it, and the whole recording, with a sound wave that fills in as it plays.
// Made every time the site is built, so the count and the photo are always the latest.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import sharp from 'sharp';
import ffmpeg from '@ffmpeg-installer/ffmpeg';
import opentype from 'opentype.js';
import { sharePhoto } from './shareImage';
import { seenLine } from './utils';

type Font = ReturnType<typeof opentype.parse>;
const run = promisify(execFile);
const root = process.cwd();
const inPublic = (p: string) => path.join(root, 'public', p);

interface Bird {
  name: string; timesSeen: number; firstSeen: Date; firstMonthOnly: boolean;
  photos: { src: string; focus?: string; focusPhone?: string }[];
  sounds: { label: string; place?: string; src?: string }[];
}
type Sound = Bird['sounds'][number];
export interface VideoCard { name: string; times: string; about: string; audio: string; photo?: { src: string; focus: string } }

const W = 1080, H = 1920, FPS = 30;
const EDGE = 60;   // space left and right of everything
const PHOTO = { x: EDGE, y: 80, w: 960, h: 1260, r: 60 };   // lined up with the words, with space all round
const WAVE = { x: 60, y: 1570, w: 960, h: 150, tall: 110, bars: 64 };   // tall: the loudest bar at rest; h leaves room for it to swell
const C = { page: '#f7f2e6', text: '#221d17', light: '#6b655b', green: '#575f47', dim: '#cac4b5', lilac: '#e0dce1' };
const LAYOUT = 5;   // raise this when the design changes, so phones fetch the new videos

export const videoCard = (d: Bird, s: Sound): VideoCard => {
  const p = sharePhoto(d.photos);
  return {
    name: d.name,
    times: seenLine(d),
    about: s.place ? `${s.label}, recorded in ${s.place}` : s.label,
    audio: s.src!,
    photo: p && { src: p.src, focus: p.focusPhone ?? p.focus ?? '50% 50%' },   // a tall frame, like the phone page
  };
};

/** "common-bulbul-song", from the recording's file name */
export const videoName = (s: Sound) => path.basename(s.src!, path.extname(s.src!));
/** its address; the ?v= changes whenever anything in the video does */
export const videoPath = (d: Bird, s: Sound) => {
  const card = videoCard(d, s);
  const hash = createHash('sha256').update(JSON.stringify([LAYOUT, card])).update(fs.readFileSync(inPublic(card.audio)));
  if (card.photo) hash.update(fs.readFileSync(inPublic(card.photo.src)));
  return `/video/fieldlog/${videoName(s)}.mp4?v=${hash.digest('hex').slice(0, 8)}`;
};

// Words are drawn as shapes, so the video looks the same wherever the site is built, with or without the fonts installed.
const face = (file: string) => {
  const b = fs.readFileSync(path.join(root, 'node_modules/@fontsource', file));
  return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const mali = (weight: number) => ['latin', 'latin-ext', 'vietnamese'].map((set) => face(`mali/files/mali-${set}-${weight}-normal.woff`));
let loaded: { bold: Font[]; plain: Font[] } | undefined;
const fonts = () => (loaded ??= { bold: mali(600), plain: mali(400) });

/** one line of text; it gets smaller if it would run past `max`. Letters like ọ and ị come from the font file that has them. */
function line(text: string, set: Font[], size: number, x: number, y: number, fill: string, max = Infinity, right = false) {
  const runs: { font: Font; text: string }[] = [];
  for (const ch of text.normalize('NFC')) {
    const font = set.find((f) => f.charToGlyphIndex(ch) > 0) ?? set[0];
    if (runs.at(-1)?.font === font) runs.at(-1)!.text += ch; else runs.push({ font, text: ch });
  }
  const width = (s: number) => runs.reduce((w, r) => w + r.font.getAdvanceWidth(r.text, s), 0);
  const fit = Math.min(size, size * (max / width(size)));
  let at = right ? x - width(fit) : x;
  return runs.map((r) => {
    const d = r.font.getPath(r.text, at, y, fit).toPathData(2);
    at += r.font.getAdvanceWidth(r.text, fit);
    return `<path fill="${fill}" d="${d}"/>`;
  }).join('');
}

const RATE = 8000;
/** the recording's loudness (0 to 1): once per bar, and smoothly for any moment in it */
async function loudness(audio: string) {
  const { stdout } = await run(ffmpeg.path, ['-v', 'error', '-i', audio, '-ac', '1', '-ar', `${RATE}`, '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 });
  const n = Math.floor(stdout.length / 2);
  const slices = (count: number) => {
    const raw = Array.from({ length: count }, (_, b) => {
      const from = Math.floor(b * n / count), to = Math.floor((b + 1) * n / count);
      let sum = 0;
      for (let i = from; i < to; i++) sum += stdout.readInt16LE(i * 2) ** 2;
      return Math.sqrt(sum / Math.max(1, to - from));
    });
    const top = Math.max(...raw, 1);
    return raw.map((l) => Math.sqrt(l / top));
  };
  return { seconds: n / RATE, levels: slices(WAVE.bars), slices };
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const PAGE = rgb(C.page), GREEN = rgb(C.green), PALE = rgb(C.dim);
const STEP = WAVE.w / WAVE.bars;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => { const c = clamp(v); return c * c * (3 - 2 * c); };
interface Bar { x: number; h: number; green: number; show: number }

/** one picture of the wave: round-ended bars with soft edges, so they can move by less than a pixel */
function paint(frame: Buffer, bars: Bar[]) {
  for (let i = 0; i < frame.length; i += 3) { frame[i] = PAGE[0]; frame[i + 1] = PAGE[1]; frame[i + 2] = PAGE[2]; }
  for (const b of bars) {
    const half = Math.min(WAVE.h / 2 - 1, Math.max(4, b.h / 2)), mid = WAVE.h / 2;
    const ink = GREEN.map((g, c) => PALE[c] + (g - PALE[c]) * b.green);
    for (let px = Math.max(0, Math.floor(b.x - 5)); px < Math.min(WAVE.w, b.x + 5); px++) {
      for (let py = Math.floor(mid - half - 1); py <= mid + half; py++) {
        const dx = px + 0.5 - b.x, dy = Math.max(0, Math.abs(py + 0.5 - mid) - (half - 4));
        const a = clamp(4.5 - Math.hypot(dx, dy)) * b.show;
        if (a <= 0) continue;
        const at = (py * WAVE.w + px) * 3;
        for (let c = 0; c < 3; c++) frame[at + c] = Math.round(PAGE[c] + (ink[c] - PAGE[c]) * a);
      }
    }
  }
}

const svg = (w: number, h: number, inner: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${inner}</svg>`);

/** everything that stays still; the sound wave is drawn over it */
async function drawCard(card: VideoCard) {
  const { bold, plain } = fonts();
  const { x, y, w, h, r } = PHOTO;
  let picture: Buffer;
  if (card.photo) {
    const [fx, fy] = card.photo.focus.split(/\s+/).map((v) => parseFloat(v) / 100);
    const { data, info } = await sharp(inPublic(card.photo.src)).rotate().resize(w, h, { fit: 'outside' }).toBuffer({ resolveWithObject: true });
    picture = await sharp(data).extract({ left: Math.round((info.width - w) * fx), top: Math.round((info.height - h) * fy), width: w, height: h }).toBuffer();
  } else {
    const feather = await sharp(inPublic('/icons/pen.svg'), { density: 360 }).resize({ height: 240 }).toBuffer();
    picture = await sharp({ create: { width: w, height: h, channels: 3, background: C.lilac } }).composite([{ input: feather }]).png().toBuffer();
  }
  picture = await sharp(picture).ensureAlpha().composite([{ input: svg(w, h, `<rect width="${w}" height="${h}" rx="${r}"/>`), blend: 'dest-in' }]).png().toBuffer();
  const logo = await sharp(inPublic('/illustrations/logo-nav.svg'), { density: 300 }).resize({ height: 56 }).png().toBuffer({ resolveWithObject: true });
  const site = 'ojiugo.club', siteW = plain[0].getAdvanceWidth(site, 32);
  const words = [
    line(card.name, bold, 68, EDGE, 1478, C.text, W - EDGE * 2),
    line(card.times, plain, 34, EDGE, 1536, C.light, W - EDGE * 2),
    line(card.about, plain, 32, EDGE, 1776, C.light, W - EDGE * 2 - siteW - logo.info.width - 60),
    line(site, plain, 32, W - EDGE, 1776, C.text, Infinity, true),
  ].join('');
  return sharp({ create: { width: W, height: H, channels: 3, background: C.page } }).composite([
    { input: picture, left: x, top: y },
    { input: svg(W, H, words), left: 0, top: 0 },
    { input: logo.data, left: Math.round(W - EDGE - siteW - logo.info.width - 14), top: 1736 },
  ]).png().toBuffer();
}

type Sounding = Awaited<ReturnType<typeof loudness>>;
/** how loud it is right now: jumps up with the sound and settles gently */
function liveLevels({ seconds, slices }: Sounding) {
  let now = 0;
  return slices(Math.max(1, Math.round(seconds * FPS))).map((l) => (now += (l - now) * (l > now ? 0.55 : 0.14)));
}
/** the whole recording in one wave; the bars turn green one by one and swell with the sound where it's playing */
function swell(s: Sounding) {
  const live = liveLevels(s);
  return (f: number): Bar[] => {
    const at = (f / FPS / s.seconds) * WAVE.bars, loud = live[f] ?? 0;
    return s.levels.map((l, i) => {
      const near = Math.exp(-(((i + 0.5 - at) / 2.6) ** 2));
      return { x: (i + 0.5) * STEP, h: Math.max(8, l * WAVE.tall) * (1 + 0.3 * near * loud) + 34 * near * loud, green: ease((at - i + 0.5) / 1.6), show: 1 };
    });
  };
}
/** the wave rolls by from right to left; what you hear now is in the middle */
function roll(s: Sounding) {
  const each = 0.11, all = s.slices(Math.max(1, Math.ceil(s.seconds / each)));
  return (f: number): Bar[] => {
    const at = f / FPS / each, reach = WAVE.bars / 2;
    return all.flatMap((l, i) => {
      const from = i + 0.5 - at;
      if (Math.abs(from) > reach) return [];
      const near = Math.exp(-((from / 1.8) ** 2));
      return [{ x: WAVE.w / 2 + from * STEP, h: Math.max(8, l * WAVE.tall) * (1 + 0.25 * near), green: ease(0.5 - from / 1.6), show: ease((reach - Math.abs(from)) / 7) }];
    });
  };
}

export async function makeShareVideo(card: VideoCard) {
  const audio = inPublic(card.audio);
  const sound = await loudness(audio);
  const bars = (process.env.WAVE === 'roll' ? roll : swell)(sound);
  const frames = Math.ceil(sound.seconds * FPS) + 3;   // a breath past the end: the whole recording, never cut
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ojiugo-video-'));
  try {
    const still = path.join(dir, 'card.png'), out = path.join(dir, 'out.mp4');
    fs.writeFileSync(still, await drawCard(card));
    const ff = spawn(ffmpeg.path, ['-v', 'error', '-y',
      '-loop', '1', '-framerate', `${FPS}`, '-i', still,
      '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${WAVE.w}x${WAVE.h}`, '-framerate', `${FPS}`, '-i', 'pipe:0', '-i', audio,
      '-filter_complex', `[0]format=yuv444p[a];[1]format=yuv444p[b];[a][b]overlay=x=${WAVE.x}:y=${WAVE.y}:format=yuv444,scale=out_color_matrix=bt709,format=yuv420p[v]`,
      '-map', '[v]', '-map', '2:a', '-t', `${frames / FPS}`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-g', `${FPS * 30}`,
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-map_metadata', '-1', '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'pipe'] });
    let trouble = '';
    ff.stderr.on('data', (d) => { trouble += d; });
    ff.stdin.on('error', () => {});   // ffmpeg stopped early; its exit code below says why
    const done = once(ff, 'close');
    for (let f = 0; f < frames && ff.exitCode === null; f++) {
      const frame = Buffer.allocUnsafe(WAVE.w * WAVE.h * 3);
      paint(frame, bars(f));
      if (!ff.stdin.write(frame)) await Promise.race([once(ff.stdin, 'drain'), done]);
    }
    ff.stdin.end();
    const [code] = await done;
    if (code !== 0) throw new Error(`sound video for ${card.name}: ${trouble}`);
    return fs.readFileSync(out);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
