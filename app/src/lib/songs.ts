import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { storage } from './storage';

/**
 * Songs and calls for a bird, from xeno-canto via our Supabase function (which holds the key).
 * Nigerian and West African recordings come first. Kept on the phone for a month.
 */
export type Song = { kind: string; place: string; length: string; url: string; credit: string; licence: string; page: string };

const MONTH = 30 * 24 * 60 * 60 * 1000;

export async function birdSongs(scientific?: string, common?: string): Promise<Song[] | null> {
  if (!supabase || !(scientific || common)) return null;
  const k = `ojiugo.songs.${(scientific || common)!.toLowerCase()}`;
  const cached = await storage.get<{ at: number; songs: Song[] } | null>(k, null);
  // an empty answer isn't kept (names differ between projects, and lookups improve) — ask again next time
  if (cached && cached.songs.length && Date.now() - cached.at < MONTH) return cached.songs;
  const { data, error } = await supabase.functions.invoke<{ recordings: Song[] }>('birdsong', { body: { scientific, common } });
  if (error || !data?.recordings) return cached?.songs?.length ? cached.songs : null;
  if (data.recordings.length) await storage.set(k, { at: Date.now(), songs: data.recordings });
  return data.recordings;
}

/** undefined while looking, null if there's nothing (or no signal), otherwise the recordings. */
export function useBirdSongs(scientific?: string, common?: string, wait = false) {
  const [songs, setSongs] = useState<Song[] | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setSongs(undefined);
    if (wait) return;                                   // still finding out the bird's proper name
    if (!scientific && !common) { setSongs(null); return; }
    birdSongs(scientific, common).then((s) => { if (live) setSongs(s); }).catch(() => {});
    return () => { live = false; };
  }, [scientific, common, wait]);
  return songs;
}
