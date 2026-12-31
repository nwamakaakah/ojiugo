// The small picture shown when a bird's link is shared (WhatsApp, X, iMessage…).
// Made from the bird's first photo every time the site is built, so new birds and changed photos get theirs by themselves.
// WhatsApp leaves the picture out when the file is over 600 KB, which the full photos are; these stay well under.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

export const SHARE_W = 1200;
export const SHARE_H = 630;
interface Photo { src: string; alt?: string; focus?: string; focusCard?: string }

const file = (src: string) => path.join(process.cwd(), 'public', src);
/** same framing as the fieldlog list card, which is almost the same shape */
const focusOf = (p: Photo) => p.focusCard ?? p.focus ?? '50% 50%';

/** the first photo whose file exists */
export const sharePhoto = <T extends Photo>(photos: T[]): T | undefined => photos.find((p) => p.src && fs.existsSync(file(p.src)));

/** its address; the ?v= changes with the photo or its framing, so apps don't keep showing an old picture */
export const shareImagePath = (slug: string, p: Photo) =>
  `/og/fieldlog/${slug}.jpg?v=${createHash('sha256').update(fs.readFileSync(file(p.src))).update(focusOf(p)).digest('hex').slice(0, 8)}`;

export async function makeShareImage(p: Photo) {
  const [fx, fy] = focusOf(p).split(/\s+/).map((v) => parseFloat(v) / 100);
  const { data, info } = await sharp(file(p.src)).rotate()
    .resize(SHARE_W, SHARE_H, { fit: 'outside' }).toBuffer({ resolveWithObject: true });
  return sharp(data)
    .extract({ left: Math.round((info.width - SHARE_W) * fx), top: Math.round((info.height - SHARE_H) * fy), width: SHARE_W, height: SHARE_H })
    .jpeg({ quality: 80, mozjpeg: true }).toBuffer();
}
