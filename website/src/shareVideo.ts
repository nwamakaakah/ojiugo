// A recording as a video, for sharing on WhatsApp, Instagram, X…: the bird's cover photo, its name,
// how many times I've seen it, and the whole recording, with a sound wave that fills in as it plays.
// Made every time the site is built, so the count and the photo are always the latest.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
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

const W = 1080, H = 1920, FPS = 10;
const EDGE = 60;   // space left and right of everything
const PHOTO = { x: EDGE, y: 110, w: 960, h: 1270, r: 60 };   // lined up with the words, with space all round
const WAVE = { x: 60, y: 1590, w: 960, h: 110, bars: 64 };
const C = { page: '#f7f2e6', text: '#221d17', light: '#6b655b', green: '#575f47', dim: '#cac4b5', lilac: '#e0dce1' };
const LAYOUT = 3;   // raise this when the design changes, so phones fetch the new videos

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
/** how loud each slice of the recording is (0 to 1), and how long the recording lasts */
async function loudness(audio: string) {
  const { stdout } = await run(ffmpeg.path, ['-v', 'error', '-i', audio, '-ac', '1', '-ar', `${RATE}`, '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 });
  const n = Math.floor(stdout.length / 2), slice = n / WAVE.bars;
  const levels = Array.from({ length: WAVE.bars }, (_, b) => {
    const from = Math.floor(b * slice), to = Math.floor((b + 1) * slice);
    let sum = 0;
    for (let i = from; i < to; i++) sum += stdout.readInt16LE(i * 2) ** 2;
    return Math.sqrt(sum / Math.max(1, to - from));
  });
  const top = Math.max(...levels, 1);
  return { seconds: n / RATE, levels: levels.map((l) => Math.sqrt(l / top)) };
}

const wave = (levels: number[], fill: string, x: number, y: number) => levels.map((l, i) => {
  const step = WAVE.w / WAVE.bars, h = Math.max(8, l * WAVE.h);
  return `<rect x="${x + i * step + step / 2 - 4}" y="${y + (WAVE.h - h) / 2}" width="8" height="${h}" rx="4" fill="${fill}"/>`;
}).join('');
const svg = (w: number, h: number, inner: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${inner}</svg>`);

/** the still picture, with the sound wave fully filled in */
async function drawCard(card: VideoCard, levels: number[]) {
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
    wave(levels, C.green, WAVE.x, WAVE.y),
    line(card.about, plain, 32, EDGE, 1776, C.light, W - EDGE * 2 - siteW - logo.info.width - 60),
    line(site, plain, 32, W - EDGE, 1776, C.text, Infinity, true),
  ].join('');
  return sharp({ create: { width: W, height: H, channels: 3, background: C.page } }).composite([
    { input: picture, left: x, top: y },
    { input: svg(W, H, words), left: 0, top: 0 },
    { input: logo.data, left: Math.round(W - EDGE - siteW - logo.info.width - 14), top: 1736 },
  ]).png().toBuffer();
}

export async function makeShareVideo(card: VideoCard) {
  const audio = inPublic(card.audio);
  const { seconds, levels } = await loudness(audio);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ojiugo-video-'));
  try {
    const still = path.join(dir, 'card.png'), cover = path.join(dir, 'cover.png'), out = path.join(dir, 'out.mp4');
    fs.writeFileSync(still, await drawCard(card, levels));
    // a pale wave lies over the green one and slides open from the left as the recording plays
    fs.writeFileSync(cover, await sharp(svg(WAVE.w * 2, WAVE.h, `<rect width="100%" height="100%" fill="${C.page}"/>${wave(levels, C.dim, 0, 0)}`)).png().toBuffer());
    const gone = `trunc(min(1,t/${seconds})*${WAVE.w})`;
    await run(ffmpeg.path, ['-v', 'error', '-y',
      '-loop', '1', '-framerate', `${FPS}`, '-i', still, '-loop', '1', '-framerate', `${FPS}`, '-i', cover, '-i', audio,
      '-filter_complex', `[0]format=yuv444p[a];[1]format=yuv444p,crop=${WAVE.w}:${WAVE.h}:'${gone}':0[b];[a][b]overlay=x='${WAVE.x}+${gone}':y=${WAVE.y}:format=yuv444,scale=out_color_matrix=bt709,format=yuv420p[v]`,
      '-map', '[v]', '-map', '2:a', '-t', `${seconds + 2 / FPS}`,   // the whole recording, never cut
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-g', `${FPS * 30}`,
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-map_metadata', '-1', '-movflags', '+faststart', out]);
    return fs.readFileSync(out);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
