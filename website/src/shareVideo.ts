// A recording as a video, for sharing on WhatsApp, Instagram, X…: the bird's cover photo, its name,
// how many times I've seen it, and the whole recording, with the logo's eye moving to every note (see shareEye.ts).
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
import { eyeOn, findNotes, PATCH, RATE } from './shareEye';
import { seenLine } from './utils';

type Font = ReturnType<typeof opentype.parse>;
const run = promisify(execFile);
const root = process.cwd();
const inPublic = (p: string) => path.join(root, 'public', p);

interface Bird {
  name: string; timesSeen: number; firstSeen: Date; firstMonthOnly: boolean;
  photos: { src: string; focus?: string; focusPhone?: string; bird?: string }[];
  sounds: { label: string; place?: string; src?: string; pitch?: string }[];
}
type Sound = Bird['sounds'][number];
export interface VideoCard { name: string; times: string; about: string; audio: string; pitch?: string; photo?: { src: string; focus: string; bird: string } }

const W = 1080, H = 1920, FPS = 60;   // 60, so quick movements stay smooth
const EDGE = 60;   // space left and right of everything
const PHOTO = { x: EDGE, y: 120, w: 960, h: 1290, r: 60 };   // lined up with the words, with space all round
const C = { page: '#f7f2e6', text: '#221d17', light: '#6b655b', lilac: '#e0dce1' };
const LAYOUT = 7;   // raise this when the design changes, so phones fetch the new videos

export const videoCard = (d: Bird, s: Sound): VideoCard => {
  const p = sharePhoto(d.photos);
  return {
    name: d.name,
    times: seenLine(d),
    about: s.place ? `${s.label}, recorded in ${s.place}` : s.label,
    audio: s.src!,
    pitch: s.pitch,
    photo: p && { src: p.src, focus: p.focusPhone ?? p.focus ?? '50% 50%', bird: p.bird ?? '50% 50%' },   // a tall frame, like the phone page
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

/** the whole recording as numbers from -1 to 1 */
async function listen(audio: string) {
  const { stdout } = await run(ffmpeg.path, ['-v', 'error', '-i', audio, '-ac', '1', '-ar', `${RATE}`, '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 });
  return Float32Array.from({ length: Math.floor(stdout.length / 2) }, (_, i) => stdout.readInt16LE(i * 2) / 32768);
}

const percent = (v: string) => v.split(/\s+/).map((n) => parseFloat(n) / 100);
const svg = (w: number, h: number, inner: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${inner}</svg>`);

/** everything that stays still, and where the bird is in it; the eye is drawn over it */
async function drawCard(card: VideoCard) {
  const { bold, plain } = fonts();
  const { x, y, w, h, r } = PHOTO;
  let picture: Buffer, bird = { x: x + w / 2, y: y + h / 2 };
  if (card.photo) {
    const [fx, fy] = percent(card.photo.focus), [bx, by] = percent(card.photo.bird);
    const { data, info } = await sharp(inPublic(card.photo.src)).rotate().resize(w, h, { fit: 'outside' }).toBuffer({ resolveWithObject: true });
    picture = await sharp(data).extract({ left: Math.round((info.width - w) * fx), top: Math.round((info.height - h) * fy), width: w, height: h }).toBuffer();
    bird = { x: x + info.width * bx - (info.width - w) * fx, y: y + info.height * by - (info.height - h) * fy };
  } else {
    const feather = await sharp(inPublic('/icons/pen.svg'), { density: 360 }).resize({ height: 240 }).toBuffer();
    picture = await sharp({ create: { width: w, height: h, channels: 3, background: C.lilac } }).composite([{ input: feather }]).png().toBuffer();
  }
  picture = await sharp(picture).ensureAlpha().composite([{ input: svg(w, h, `<rect width="${w}" height="${h}" rx="${r}"/>`), blend: 'dest-in' }]).png().toBuffer();
  const logo = await sharp(inPublic('/illustrations/logo-nav.svg'), { density: 300 }).resize({ height: 56 }).png().toBuffer({ resolveWithObject: true });
  const site = 'ojiugo.club', siteW = plain[0].getAdvanceWidth(site, 32);
  const words = [
    line(card.name, bold, 68, EDGE, 1535, C.text, W - EDGE * 2),
    line(card.times, plain, 34, EDGE, 1594, C.light, W - EDGE * 2),
    line(card.about, plain, 32, EDGE, 1790, C.light, W - EDGE * 2 - siteW - logo.info.width - 60),
    line(site, plain, 32, W - EDGE, 1790, C.text, Infinity, true),
  ].join('');
  const still = await sharp({ create: { width: W, height: H, channels: 3, background: C.page } }).composite([
    { input: picture, left: x, top: y },
    { input: svg(W, H, words), left: 0, top: 0 },
    { input: logo.data, left: Math.round(W - EDGE - siteW - logo.info.width - 14), top: 1750 },
  ]).png().toBuffer();
  return { still, bird };
}

export async function makeShareVideo(card: VideoCard) {
  const audio = inPublic(card.audio);
  const [sound, { still, bird }] = await Promise.all([listen(audio), drawCard(card)]);
  const seconds = sound.length / RATE;
  const behind = await sharp(still).extract({ left: PATCH.x, top: PATCH.y, width: PATCH.w, height: PATCH.h }).png().toBuffer();
  const eye = await eyeOn(behind, findNotes(sound, card.pitch), seconds, bird);
  const frames = Math.ceil(seconds * FPS) + 3;   // a breath past the end: the whole recording, never cut
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ojiugo-video-'));
  try {
    const picture = path.join(dir, 'card.png'), out = path.join(dir, 'out.mp4');
    fs.writeFileSync(picture, still);
    const ff = spawn(ffmpeg.path, ['-v', 'error', '-y',
      '-framerate', `${FPS}`, '-i', picture,
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${PATCH.w}x${PATCH.h}`, '-framerate', `${FPS}`, '-i', 'pipe:0', '-i', audio,
      '-filter_complex', `[0]scale=out_color_matrix=bt709,format=yuv420p,loop=loop=-1:size=1[a];[1]scale=out_color_matrix=bt709,format=yuv420p[b];[a][b]overlay=x=${PATCH.x}:y=${PATCH.y}[v]`,
      '-map', '[v]', '-map', '2:a', '-t', `${frames / FPS}`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-g', `${FPS * 30}`,
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-map_metadata', '-1', '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'pipe'] });
    let trouble = '';
    ff.stderr.on('data', (d) => { trouble += d; });
    ff.stdin.on('error', () => {});   // ffmpeg stopped early; its exit code below says why
    const done = once(ff, 'close');
    for (let f = 0; f < frames && ff.exitCode === null; f++) {
      if (!ff.stdin.write(Buffer.from(eye(f / FPS)))) await Promise.race([once(ff.stdin, 'drain'), done]);
    }
    ff.stdin.end();
    const [code] = await done;
    if (code !== 0) throw new Error(`sound video for ${card.name}: ${trouble}`);
    return fs.readFileSync(out);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
