// one share picture per bird that has a photo; see src/shareImage.ts
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { makeShareImage, sharePhoto } from '../../../shareImage';

export async function getStaticPaths() {
  const entries = await getCollection('fieldlog');
  return entries.flatMap((entry) => {
    const photo = sharePhoto(entry.data.photos);
    return photo ? [{ params: { slug: entry.id }, props: { photo } }] : [];
  });
}

export const GET: APIRoute = async ({ props }) =>
  new Response(new Uint8Array(await makeShareImage(props.photo)), { headers: { 'Content-Type': 'image/jpeg' } });
