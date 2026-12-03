// ọjịugo — bird songs & calls from xeno-canto. The key stays on Supabase (secret XC_KEY).
// Picks up to three good recordings of a species, preferring Nigeria, then West Africa, then anywhere.
import { createClient } from 'npm:@supabase/supabase-js@2';

// only signed-in ọjịugo birders may use the key (works with the new sb_publishable keys)
async function signedIn(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token || token.startsWith('sb_')) return false;
  const url = Deno.env.get('SUPABASE_URL'), anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anon) return false;
  try {
    const { data, error } = await createClient(url, anon).auth.getUser(token);
    return !error && !!data.user;
  } catch (e) { console.error('sign-in check failed:', String(e)); return false; }
}

const KEY = Deno.env.get('XC_KEY') ?? '';
const cors = {
  'Access-Control-Allow-Origin': '*',
  // the web app (app.ojiugo.club) sends a few extra supabase headers; phones don't care about these
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-region, accept, accept-profile, content-profile',
  'Access-Control-Max-Age': '86400',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};
function json(body: unknown, status = 200, maxAge = 0) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', ...(maxAge ? { 'Cache-Control': `public, max-age=${maxAge}` } : {}) },
  });
}
type Rec = { id: string; type?: string; cnt?: string; loc?: string; length?: string; file?: string; rec?: string; lic?: string; url?: string; q?: string };

const NEAR = ['nigeria', 'ghana', 'cameroon', 'benin', 'togo', 'niger', 'chad', "côte d'ivoire", 'ivory coast', 'burkina faso', 'senegal', 'gambia', 'sierra leone', 'liberia', 'guinea', 'mali'];
const rank = (r: Rec) => {
  const c = (r.cnt ?? '').toLowerCase();
  const where = c === 'nigeria' ? 0 : NEAR.includes(c) ? 1 : 2;
  const quality = 'ABCDE'.indexOf(r.q ?? 'E');
  return where * 10 + (quality < 0 ? 5 : quality);
};
const https = (u?: string) => (u ? (u.startsWith('//') ? `https:${u}` : u) : '');
// "//creativecommons.org/licenses/by-nc-sa/4.0/" → "CC BY-NC-SA"
const licence = (u?: string) => { const m = (u ?? '').match(/licenses\/([a-z-]+)\//i); return m ? `CC ${m[1].toUpperCase()}` : ''; };

async function search(query: string) {
  const url = `https://xeno-canto.org/api/3/recordings?query=${encodeURIComponent(query)}&key=${encodeURIComponent(KEY)}`;
  const r = await fetch(url);
  if (!r.ok) {
    const why = (await r.text().catch(() => '')).slice(0, 300);
    console.error(`birdsong: xeno-canto replied ${r.status} for ${query}: ${why}`);
    throw new Error(`xeno-canto replied ${r.status}`);
  }
  const data = (await r.json()) as { recordings?: Rec[] };
  return data.recordings ?? [];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!(await signedIn(req))) return json({ error: 'please sign in' }, 401);
  try {
    if (!KEY) { console.error('birdsong: XC_KEY secret is not set'); return json({ error: 'XC_KEY secret is not set' }, 500); }
    const p = req.method === 'POST' ? await req.json().catch(() => ({})) : Object.fromEntries(new URL(req.url).searchParams);
    const scientific = String(p.scientific ?? '').trim().slice(0, 80);
    const common = String(p.common ?? '').trim().slice(0, 80);
    if (!scientific && !common) return json({ error: 'scientific or common name needed' }, 400);

    // Names differ between projects (iNaturalist calls the Shikra "Tachyspiza badia", xeno-canto may still use
    // "Accipiter badius"), so try the scientific name first, then genus + species, then the English name.
    const [genus, epithet] = scientific.split(/\s+/);
    const tries = [
      ...(scientific ? [`sp:"${scientific}" q:A`, `sp:"${scientific}"`] : []),
      ...(genus && epithet ? [`gen:${genus} sp:${epithet}`] : []),
      ...(common ? [`en:"${common}" q:A`, `en:"${common}"`] : []),
    ];
    // all at once (each takes a moment), then keep them in the order above
    const found = await Promise.all(tries.map((q) => search(q).catch(() => [] as Rec[])));
    const recs: Rec[] = found.flat();

    // best first; one of each kind (song, call…) where we can, three at most
    const seen = new Set<string>(); const kinds = new Set<string>(); const picked: Rec[] = [];
    for (const r of recs.filter((x) => x.file).sort((a, b) => rank(a) - rank(b))) {
      if (seen.has(r.id)) continue; seen.add(r.id);
      const kind = (r.type ?? 'song').split(',')[0].trim().toLowerCase() || 'song';
      if (kinds.has(kind) && picked.length < 2 && recs.length > 3) continue;
      kinds.add(kind); picked.push(r);
      if (picked.length === 3) break;
    }
    const recordings = picked.map((r) => ({
      kind: (r.type ?? 'song').split(',')[0].trim().toLowerCase() || 'song',
      place: [r.loc?.split(',')[0]?.trim(), r.cnt].filter(Boolean).join(', '),
      length: r.length ?? '',
      url: https(r.file),
      credit: r.rec ?? '',
      licence: licence(r.lic),
      page: https(r.url),
    }));
    return json({ recordings }, 200, 86400);
  } catch (e) {
    console.error('birdsong failed:', String(e));
    return json({ error: String(e) }, 500);
  }
});
