import { useEffect, useState } from 'react';
import * as Location from 'expo-location';
import { supabase } from './supabase';
import { storage } from './storage';
import { parseCoords } from './places';

/**
 * "Seen near you lately" — species reported on eBird within ~25 km in the last two weeks.
 * The app asks our Supabase function (which holds the eBird key); results are kept for a few hours.
 * Location: the last spot the birder picked, or the phone's last known position if they've already
 * allowed location — it never asks for permission just for this.
 */
export type NearBird = { code: string; common: string; scientific: string; place: string; seen: string; count: number | null };

const FRESH = 6 * 60 * 60 * 1000;

async function whereAbouts(): Promise<{ lat: number; lon: number } | null> {
  const saved = parseCoords(await storage.get<string>('ojiugo.lastCoords', ''));
  if (saved) return saved;
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== 'granted') return null;
    const last = await Location.getLastKnownPositionAsync();
    return last ? { lat: last.coords.latitude, lon: last.coords.longitude } : null;
  } catch { return null; }
}

export async function nearbyBirds(): Promise<NearBird[] | null> {
  if (!supabase) return null;
  const here = await whereAbouts();
  if (!here) return null;
  const k = `ojiugo.ebird.${here.lat.toFixed(2)},${here.lon.toFixed(2)}`;
  const cached = await storage.get<{ at: number; birds: NearBird[] } | null>(k, null);
  if (cached && Date.now() - cached.at < FRESH) return cached.birds;
  const { data, error } = await supabase.functions.invoke<{ birds: NearBird[] }>('ebird', { body: { lat: here.lat, lng: here.lon } });
  if (error || !data?.birds) return cached?.birds ?? null;     // no signal: last list if we have one
  await storage.set(k, { at: Date.now(), birds: data.birds });
  return data.birds;
}

let memo: Promise<NearBird[] | null> | null = null;
let memoAt = 0;
/** Shared between screens so it's fetched once per visit. */
export function useNearbyBirds() {
  const [birds, setBirds] = useState<NearBird[] | null>(null);
  useEffect(() => {
    let live = true;
    if (!memo || Date.now() - memoAt > 10 * 60 * 1000) { memo = nearbyBirds().catch(() => null); memoAt = Date.now(); }
    memo.then((b) => { if (live) setBirds(b); });
    return () => { live = false; };
  }, []);
  return birds;
}

/** "today", "yesterday", "5 days ago" from eBird's "2026-11-30 07:15" */
export function seenAgo(obsDt: string) {
  const d = new Date(obsDt.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

export const sameBird = (b: NearBird, name: string) => {
  const n = name.trim().toLowerCase();
  return b.common.toLowerCase() === n || b.scientific.toLowerCase() === n;
};
