// ọjịugo — daily clean-up of closed diaries.
// When a birder deletes their diary it's only put away (user_metadata.closing_at). After 30 days this
// clears it for good: their photos (through the Storage API), then their account — pages go with it
// (entries are "on delete cascade"). Run once a day from Supabase → Integrations → Cron.
// It takes no input and only ever removes diaries that are already past their 30 days, so it's safe to call.
import { createClient } from 'npm:@supabase/supabase-js@2';

const DAYS = 30;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async () => {
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json({ error: 'missing Supabase settings' }, 500);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const cutoff = Date.now() - DAYS * 86_400_000;

  // 1. find diaries whose 30 days are up
  const due: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return json({ error: error.message }, 500);
    for (const u of data.users) {
      const closing = u.user_metadata?.closing_at as string | undefined;
      if (closing && new Date(closing).getTime() < cutoff) due.push(u.id);
    }
    if (data.users.length < 1000) break;
  }

  // 2. clear each one: photos first, then the account (and its pages with it)
  let cleared = 0;
  for (const id of due) {
    try {
      for (;;) {
        const { data } = await admin.storage.from('photos').list(id, { limit: 1000 });
        if (!data?.length) break;
        await admin.storage.from('photos').remove(data.map((f) => `${id}/${f.name}`));
        if (data.length < 1000) break;
      }
      const { error } = await admin.auth.admin.deleteUser(id);
      if (!error) cleared++;
    } catch { /* try again tomorrow */ }
  }
  return json({ due: due.length, cleared });
});
