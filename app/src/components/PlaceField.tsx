import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';
import { T } from './ui';
import { Line } from './form';
import { Icon } from './Icon';
import { Press as Pressable } from './Press';
import { formatCoords, parseCoords, placeHere, placeLabel, searchPlaces, type Place } from '../lib/places';
import { storage } from '../lib/storage';
import { tick } from '../lib/feedback';

type Recent = { label: string; coords: string };
const RECENT = 'ojiugo.recentPlaces';

/**
 * "name the spot", with a place list that opens as soon as you tap in:
 *   • "use where I am now" (the phone's GPS) is always first
 *   • before you type: the places you've used lately, one tap each
 *   • as you type: matching places (the words you typed highlighted), plus "keep … as typed"
 * The whole name is selected when you tap in, so typing replaces it; × clears it; Enter takes the first match.
 * Picking a place calls onPicked too, so a screen can apply it straight away.
 */
export function PlaceField({ place, coords, onChange, onPicked, autoFocus }: {
  place: string; coords: string;
  onChange: (place: string, coords: string) => void;
  onPicked?: (place: string, coords: string) => void;
  autoFocus?: boolean;
}) {
  const { colors } = useTheme();
  const [focus, setFocus] = useState(!!autoFocus);
  const [results, setResults] = useState<Place[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState('');
  const [near, setNear] = useState<{ lat: number; lon: number } | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [typed, setTyped] = useState(false);
  const found = useRef('');   // coordinates of a spot GPS found but couldn't name — kept until they name it or clear it
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    storage.get<string>('ojiugo.lastCoords', '').then((c) => setNear(parseCoords(c)));
    storage.get<Recent[]>(RECENT, []).then((r) => setRecent(r.filter((x) => x.label !== 'where I was standing')));   // an old stand-in name, never a real place
  }, []);

  // search as they type (a short pause first, so it isn't firing on every letter)
  const q = place.trim();
  useEffect(() => {
    if (!typed) return;
    if (q.length < 2) { setResults(null); setLoading(false); return; }
    const ctl = new AbortController();
    setLoading(true);
    const t = setTimeout(() => {
      searchPlaces(q, near, ctl.signal)
        .then((r) => { setResults(r.slice(0, 6)); setNote(''); })
        .catch((e) => { if (e?.name !== 'AbortError') { setResults([]); setNote('can’t search places right now — what you type is still kept'); } })
        .finally(() => setLoading(false));
    }, 250);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q, near, typed]);

  const remember = async (label: string, c: string) => {
    const list = [{ label, coords: c }, ...recent.filter((r) => r.label.toLowerCase() !== label.toLowerCase())].slice(0, 5);
    setRecent(list); await storage.set(RECENT, list);
  };
  const done = (label: string, c: string) => {
    tick();
    found.current = ''; setTyped(false); setResults(null); setFocus(false); setNote('');
    onChange(label, c); onPicked?.(label, c);
    if (label) remember(label, c);
    if (c) storage.set('ojiugo.lastCoords', c);
  };
  const pick = (p: Place) => done(placeLabel(p), formatCoords(p.lat, p.lon));   // name, town, state — coordinates kept quietly
  const keepTyped = () => done(q, found.current);   // a name typed for the spot GPS just found keeps its coordinates

  const here = async () => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    setLocating(true); setNote('');
    const r = await placeHere();
    setLocating(false);
    if (r.place) pick(r.place);
    else {
      // we know where they are but not what it's called: keep the spot, let them type its name
      if (r.coords) { const c = formatCoords(r.coords.lat, r.coords.lon); found.current = c; onChange('', c); storage.set('ojiugo.lastCoords', c); setTyped(true); }
      setNote(r.error ?? 'couldn’t find you — try typing the place instead');
    }
  };

  const clear = () => { found.current = ''; setTyped(true); onChange('', ''); setResults(null); setFocus(true); };

  const showRecent = focus && !typed && recent.length > 0;
  const showResults = focus && typed && q.length >= 2;
  const open = focus;
  const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.md, paddingVertical: space.md, paddingHorizontal: space.md };
  const divider = { borderTopWidth: 1, borderTopColor: colors.borderSubtle };
  const exact = (results ?? []).some((p) => placeLabel(p).toLowerCase() === q.toLowerCase() || p.name.toLowerCase() === q.toLowerCase());

  return (
    <View style={{ gap: space.xs }}>
      <Line value={place} placeholder="search a place, or name the spot" autoFocus={autoFocus} selectTextOnFocus
        returnKeyType="done" autoCorrect={false}
        onChangeText={(v) => { setTyped(true); onChange(v, found.current); }}   // typed by hand: old coordinates go, unless they're naming the spot GPS just found
        onSubmitEditing={() => (results?.length ? pick(results[0]) : q ? keepTyped() : undefined)}
        onFocus={() => { if (blurTimer.current) clearTimeout(blurTimer.current); setFocus(true); }}
        onBlur={() => { blurTimer.current = setTimeout(() => setFocus(false), 200); }}
        right={
          loading ? <ActivityIndicator size="small" color={colors.iconSubtle} />
          : place ? (
            <Pressable accessibilityRole="button" accessibilityLabel="clear the place" onPress={clear} hitSlop={10} style={{ padding: 2 }}>
              <Icon name="plus" color={colors.iconSubtle} size={18} rotate={45} />
            </Pressable>
          ) : <Icon name="pin" color={colors.iconSubtle} size={20} />
        } />

      {open ? (
        <View style={{ borderRadius: radius.lg, backgroundColor: colors.surfacePage, overflow: 'hidden', borderWidth: 1, borderColor: colors.borderSubtle }}>
          <Pressable accessibilityRole="button" onPress={here} disabled={locating} style={row}>
            {locating ? <ActivityIndicator size="small" color={colors.actionPrimary} /> : <Icon name="pin" color={colors.actionPrimary} size={20} />}
            <T v="label" color={colors.textInteractive}>{locating ? 'finding you…' : 'use where I am now'}</T>
          </Pressable>

          {showRecent ? (
            <>
              <View style={[row, divider, { paddingVertical: space.xs + 2 }]}><T v="overline" color={colors.textLight}>recent places</T></View>
              {recent.slice(0, 4).map((r) => (
                <Pressable key={r.label} accessibilityRole="button" onPress={() => done(r.label, r.coords)} style={[row, divider]}>
                  <Icon name="pin" color={colors.iconSubtle} size={18} />
                  <T v="bodyMd" style={{ flex: 1 }} numberOfLines={1}>{r.label}</T>
                </Pressable>
              ))}
            </>
          ) : null}

          {showResults ? (
            <>
              {loading && !results?.length ? (
                <View style={[row, divider]}>
                  <ActivityIndicator size="small" color={colors.iconSubtle} />
                  <T v="bodySm" color={colors.textLight}>searching for “{q}”…</T>
                </View>
              ) : null}
              {(results ?? []).map((p, i) => (
                <Pressable key={`${p.name}-${p.lat}-${i}`} accessibilityRole="button" onPress={() => pick(p)} style={[row, divider]}>
                  <Icon name="pin" color={colors.iconSubtle} size={18} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Marked text={p.name} q={q} />
                    {p.area ? <T v="bodySm" color={colors.textLight}>{p.area}</T> : null}
                  </View>
                </Pressable>
              ))}
              {!loading && results && !results.length && !note ? (
                <View style={[row, divider]}><T v="bodySm" color={colors.textLight}>no places match “{q}”</T></View>
              ) : null}
              {!exact && !loading ? (
                <Pressable accessibilityRole="button" onPress={keepTyped} style={[row, divider]}>
                  <Icon name="pen" color={colors.iconSubtle} size={18} />
                  <T v="bodyMd" color={colors.textSubtle} style={{ flex: 1 }} numberOfLines={1}>keep “{q}” as you typed it</T>
                </Pressable>
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}
      {note ? <T v="bodySm" color={colors.textSubtle}>{note}</T> : null}
    </View>
  );
}

/** The place name with the words you typed in bold. */
function Marked({ text, q }: { text: string; q: string }) {
  const words = q.toLowerCase().split(/[\s,]+/).filter((w) => w.length > 1);
  if (!words.length) return <T v="bodyMd">{text}</T>;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'i');
  return (
    <T v="bodyMd">
      {text.split(new RegExp(re.source, 'ig')).map((part, i) => (words.includes(part.toLowerCase())
        ? <T key={i} v="bodyMd" style={{ fontWeight: '600' }}>{part}</T>
        : part))}
    </T>
  );
}
