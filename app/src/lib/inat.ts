import { useEffect, useState } from 'react';
import { storage } from './storage';

/**
 * Bird names, photos and short descriptions from iNaturalist (api.inaturalist.org — free, no key).
 * Birds only (taxon 3 = Aves), species level, English names.
 *
 * Photos: only openly licensed ones (Creative Commons / public domain) are used, always shown with their credit.
 * Descriptions come from Wikipedia via iNaturalist, credited the same way.
 * Results are kept on the phone for a month, so each bird is only looked up once and works offline after.
 */
const API = 'https://api.inaturalist.org/v1';
const BIRDS = '3';
const MONTH = 30 * 24 * 60 * 60 * 1000;

export type BirdPhoto = { url: string; thumb: string; credit: string };
export type BirdHit = { id: number; common: string; scientific: string; thumb?: string };
export type BirdDetails = {
  id: number;
  common: string;
  scientific: string;
  about?: string;          // a few plain sentences
  wikipedia?: string;      // link for "read more"
  photos: BirdPhoto[];
  status?: string;         // e.g. "least concern"
  family?: string;         // e.g. "hawks, eagles & kites"
  observed?: number;       // how many times it's been recorded on iNaturalist, worldwide
};

type Photo = { url?: string; square_url?: string; medium_url?: string; large_url?: string; attribution?: string; license_code?: string | null };
type Taxon = {
  id: number; name: string; rank: string; preferred_common_name?: string;
  default_photo?: Photo | null; taxon_photos?: { photo: Photo }[];
  wikipedia_summary?: string | null; wikipedia_url?: string | null;
  conservation_status?: { status_name?: string; authority?: string } | null;
  conservation_statuses?: { status_name?: string; authority?: string; place?: unknown }[];
  observations_count?: number;
  ancestors?: { rank: string; name: string; preferred_common_name?: string }[];
};

const open = (p?: Photo | null) => !!p && !!p.license_code;          // skip "all rights reserved" photos
// iNaturalist photo links end in square.jpg / medium.jpg / large.jpg — any one gives the others
const size = (p: Photo, s: 'square' | 'medium' | 'large') =>
  p[`${s}_url` as const] ?? (p.url ?? p.square_url ?? p.medium_url ?? '').replace(/\/(square|small|thumb|medium|large|original)\./, `/${s}.`);
const toPhoto = (p: Photo): BirdPhoto => ({
  url: size(p, 'large'),
  thumb: size(p, 'square'),
  credit: (p.attribution ?? '').replace(/\s*\(c\)\s*/i, '© ').replace(/, some rights reserved/i, '')
    // "© Greg Lasley (CC BY-NC), uploaded by Greg Lasley" — say the name once
    .replace(/^(©\s*)(.+?)(\s*\([^)]*\))?,\s*uploaded by\s+\2\s*$/i, '$1$2$3').trim(),
});
const cap = (s: string) => s.replace(/(^|\s|-)\p{L}/gu, (m) => m.toUpperCase());

// "<b>Robin</b> is a small … bird.<br>" → the first few plain sentences
function plain(html?: string | null, max = 3) {
  if (!html) return undefined;
  const text = html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim();
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text];
  return sentences.slice(0, max).join('').trim();
}

// "Hawks, Eagles, and Kites" → "hawks, eagles & kites"
const familyName = (a?: { name: string; preferred_common_name?: string }) =>
  a ? (a.preferred_common_name ?? a.name).toLowerCase().replace(/,? and /, ' & ') : undefined;

// IUCN Red List categories as Wikidata stores them (property P141)
const IUCN: Record<string, string> = {
  Q211005: 'least concern', Q719675: 'near threatened', Q278113: 'vulnerable', Q11394: 'endangered',
  Q219127: 'critically endangered', Q239509: 'extinct in the wild', Q237350: 'extinct', Q3245245: 'data deficient',
};
/** Backup for the survival outlook (doesn't hold up the page): Wikidata, found through the bird's Wikipedia page or its scientific name. */
export async function wikidataStatus(scientific: string, wikipedia?: string): Promise<string | undefined> {
  try {
    const page = wikipedia?.replace(/^http:/, 'https:').replace(/^https:\/\/en\.m\./, 'https://en.');
    const q = `SELECT ?s WHERE {
      { ?t wdt:P225 ${JSON.stringify(scientific)} } ${page ? `UNION { <${encodeURI(decodeURI(page))}> schema:about ?t }` : ''}
      ?t wdt:P141 ?s } LIMIT 1`;
    const r = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, { headers: { Accept: 'application/sparql-results+json' } });
    if (!r.ok) return undefined;
    const j = (await r.json()) as { results?: { bindings?: { s?: { value?: string } }[] } };
    const id = j.results?.bindings?.[0]?.s?.value?.split('/').pop();
    return id ? IUCN[id] : undefined;
  } catch { return undefined; }
}

async function get<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API}${path}?${new URLSearchParams({ locale: 'en', ...params })}`, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`iNaturalist ${res.status}`);
  return res.json() as Promise<T>;
}

/** Bird names that match what's typed, with a small photo — for "know its name?". */
export async function searchBirds(q: string, signal?: AbortSignal): Promise<BirdHit[]> {
  const { results } = await get<{ results: Taxon[] }>('/taxa/autocomplete', { q, taxon_id: BIRDS, rank: 'species', per_page: '6' }, signal);
  return results
    .filter((t) => t.rank === 'species')
    .map((t) => ({ id: t.id, common: cap(t.preferred_common_name ?? t.name), scientific: t.name, thumb: open(t.default_photo) ? size(t.default_photo!, 'square') : undefined }));
}

const key = (name: string) => `ojiugo.inat5.${name.trim().toLowerCase()}`;   // inat2: now with family & sightings count

/** Everything for a bird's page, looked up by the name in the diary (common or scientific). */
export async function birdDetails(name: string): Promise<BirdDetails | null> {
  const cached = await storage.get<{ at: number; d: BirdDetails | null } | null>(key(name), null);
  if (cached && Date.now() - cached.at < MONTH) return cached.d;

  const { results } = await get<{ results: Taxon[] }>('/taxa', { q: name, taxon_id: BIRDS, rank: 'species', per_page: '1', is_active: 'true' });
  const hit = results[0];
  let d: BirdDetails | null = null;
  if (hit) {
    const { results: [t] } = await get<{ results: Taxon[] }>(`/taxa/${hit.id}`, {});
    const photos = [t.default_photo, ...(t.taxon_photos ?? []).map((x) => x.photo)]
      .filter(open).map((p) => toPhoto(p!))
      .filter((p, i, all) => p.url && all.findIndex((q) => q.url === p.url) === i)
      .slice(0, 4);
    // the IUCN rating: iNaturalist keeps the worldwide one in conservation_statuses (place = none);
    // conservation_status on its own is often empty or local
    const iucn = (c?: { authority?: string } | null) => !!c && /iucn/i.test(c.authority ?? '');
    const all = t.conservation_statuses ?? [];
    const cs = (iucn(t.conservation_status) ? t.conservation_status : null) ?? all.find((c) => iucn(c) && !c.place) ?? all.find(iucn);
    const outlook = cs?.status_name ? cs.status_name.toLowerCase() : undefined;   // Wikidata fills the gap later (useOutlook)
    d = {
      id: t.id,
      common: cap(t.preferred_common_name ?? t.name),
      scientific: t.name,
      about: plain(t.wikipedia_summary),
      wikipedia: t.wikipedia_url ?? undefined,
      photos,
      status: outlook,
      family: familyName(t.ancestors?.find((a) => a.rank === 'family')),
      observed: t.observations_count ?? undefined,
    };
  }
  await storage.set(key(name), { at: Date.now(), d });
  return d;
}

/** For screens: undefined while loading, null if iNaturalist doesn't know it (or there's no signal). */
export function useBirdDetails(name?: string) {
  const [d, setD] = useState<BirdDetails | null | undefined>(undefined);
  useEffect(() => {
    if (!name?.trim()) { setD(null); return; }
    let live = true;
    setD(undefined);
    birdDetails(name).then((x) => { if (live) setD(x); }).catch(() => { if (live) setD(null); });
    return () => { live = false; };
  }, [name]);
  return d;
}

/** Survival outlook for a bird page: iNaturalist's if it has one, otherwise asked of Wikidata in the background (kept a month). */
export function useOutlook(d: BirdDetails | null | undefined) {
  const [wd, setWd] = useState<string | undefined>(undefined);
  useEffect(() => {
    setWd(undefined);
    if (!d || d.status) return;
    let live = true;
    const k = `ojiugo.outlook.${d.scientific.toLowerCase()}`;
    (async () => {
      const cached = await storage.get<{ at: number; s?: string } | null>(k, null);
      if (cached?.s && Date.now() - cached.at < MONTH) { if (live) setWd(cached.s); return; }
      const s = await wikidataStatus(d.scientific, d.wikipedia);
      if (s) await storage.set(k, { at: Date.now(), s });
      if (live) setWd(s);
    })().catch(() => {});
    return () => { live = false; };
  }, [d]);
  return d?.status ?? wd;
}

/**
 * A short line about the bird for the share card, taken from its real description:
 * "The shikra (Tachyspiza badia) is a small bird of prey in the family Accipitridae found widely…"
 *   → "a small bird of prey from the hawks, eagles & kites family"
 */
export function cardLine(d?: BirdDetails | null): string | undefined {
  const first = d?.about?.split(/(?<=[.!?])\s+/)[0];
  const m = first?.match(/\b(?:is|are|was)\s+(an?|one of the|the)\s+(.+)$/i);
  if (!d || !m) return undefined;
  let s = `${m[1].toLowerCase()} ${m[2]}`.replace(/[.!?]+$/, '').replace(/\s*\([^)]*\)/g, '');
  s = s.replace(/^an? (?:species|kind|type) of (?:bird )?/, (x) => (x.includes('bird') ? 'a bird ' : 'a '));  // "a species of heron" → "a heron"
  s = s.replace(/^a ([aeiou])/i, 'an $1');
  s = s.replace(/\s+(?:in|of)\s+the\s+(?:bird\s+)?family\s+[A-Z][a-z]+/, d.family ? ` from the ${d.family} family` : '');
  s = s.replace(/\bpasserine bird\b/, 'perching bird').replace(/\bpasserine\b/, 'perching bird');
  // stop at the first aside ("…, which also includes…", "…found widely in…")
  const stops = [', which', ', also', ', and', ' found ', ' native ', ' that ', ' where ', ' in the genus', ' in the crow genus'].map((b) => s.indexOf(b)).filter((i) => i > 5);
  if (stops.length) s = s.slice(0, Math.min(...stops));
  s = s.replace(/[,;:\s]+$/, '');
  if (s.length < 32 && d.family && !s.includes(' family')) s = `${s} from the ${d.family} family`;
  if (s.length > 80) s = s.slice(0, s.lastIndexOf(' ', 78)) + '…';
  return s.trim();
}
