// ọjịugo — "seen near you lately", from eBird.
// The eBird key stays here on Supabase (secret EBIRD_KEY), never in the app.
// Called by signed-in birders with their rough location; returns the species reported nearby recently.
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

const KEY = Deno.env.get('EBIRD_KEY') ?? '';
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

type Obs = { speciesCode: string; comName: string; sciName: string; locName: string; obsDt: string; howMany?: number };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!(await signedIn(req))) return json({ error: 'please sign in' }, 401);
  try {
    if (!KEY) return json({ error: 'EBIRD_KEY secret is not set' }, 500);
    const p = req.method === 'POST' ? await req.json().catch(() => ({})) : Object.fromEntries(new URL(req.url).searchParams);
    const lat = Number(p.lat), lng = Number(p.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return json({ error: 'lat and lng are needed' }, 400);
    const dist = Math.min(50, Math.max(1, Number(p.dist) || 25));   // km
    const back = Math.min(30, Math.max(1, Number(p.back) || 14));   // days

    // rounded to ~1 km: eBird doesn't need to know exactly where the birder is standing
    const url = `https://api.ebird.org/v2/data/obs/geo/recent?lat=${lat.toFixed(2)}&lng=${lng.toFixed(2)}&dist=${dist}&back=${back}&maxResults=200&sppLocale=en`;
    const r = await fetch(url, { headers: { 'X-eBirdApiToken': KEY } });
    if (!r.ok) return json({ error: `eBird replied ${r.status}` }, 502);
    const obs = (await r.json()) as Obs[];

    // one row per species (eBird already gives the latest report of each), newest first
    const birds = obs
      .map((o) => ({ code: o.speciesCode, common: o.comName, scientific: o.sciName, place: o.locName, seen: o.obsDt, count: o.howMany ?? null }))
      .sort((a, b) => b.seen.localeCompare(a.seen));
    return json({ birds, dist, back }, 200, 3600);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
