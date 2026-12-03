import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';
import { T } from './ui';
import { Line } from './form';
import { Press as Pressable } from './Press';
import { searchBirds, type BirdHit } from '../lib/inat';
import { seenAgo, useNearbyBirds } from '../lib/ebird';
import { tick } from '../lib/feedback';

/**
 * "know its name?" with bird suggestions from iNaturalist under it, as you type.
 * Picking one fills in the bird's proper name; typing your own name is always fine too.
 */
export function BirdNameField({ value, onChange, placeholder = 'it’s fine not to know' }: {
  value: string; onChange: (name: string) => void; placeholder?: string;
}) {
  const { colors } = useTheme();
  const [hits, setHits] = useState<BirdHit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [focus, setFocus] = useState(false);
  const typed = useRef(false);
  const nearby = useNearbyBirds();   // birds reported near you lately (eBird), shown before you type

  useEffect(() => {
    if (!typed.current) return;
    const q = value.trim();
    if (q.length < 2) { setHits(null); return; }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      searchBirds(q, ctl.signal)
        .then((r) => setHits(r.filter((h) => h.common.toLowerCase() !== q.toLowerCase() || r.length > 1)))
        .catch((e) => { if (e?.name !== 'AbortError') setHits(null); })   // no signal: just let them type
        .finally(() => setLoading(false));
    }, 300);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [value]);

  const pick = (h: BirdHit) => { tick(); typed.current = false; onChange(h.common); setHits(null); };
  const show = focus && !!hits?.length;
  const showNearby = focus && value.trim().length < 2 && !!nearby?.length;
  const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.md, paddingVertical: space.sm + 2, paddingHorizontal: space.md };

  return (
    <View style={{ gap: space.xs }}>
      <Line value={value} placeholder={placeholder} autoCapitalize="words"
        onChangeText={(v) => { typed.current = true; onChange(v); }}
        onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)}
        right={loading ? <ActivityIndicator size="small" color={colors.iconSubtle} /> : undefined} />
      {showNearby ? (
        <View style={{ borderRadius: radius.lg, backgroundColor: colors.surfacePage, overflow: 'hidden', borderWidth: 1, borderColor: colors.borderSubtle }}>
          <View style={[row, { paddingVertical: space.xs + 4 }]}>
            <T v="overline" color={colors.textLight}>seen near you lately</T>
          </View>
          {nearby!.slice(0, 6).map((b) => (
            <Pressable key={b.code} accessibilityRole="button" onPress={() => { tick(); typed.current = false; onChange(b.common); setFocus(false); }}
              style={[row, { borderTopWidth: 1, borderTopColor: colors.borderSubtle }]}>
              <View style={{ flex: 1, gap: 1 }}>
                <T v="bodyMd">{b.common}</T>
                <T v="bodySm" color={colors.textLight} numberOfLines={1}>{[seenAgo(b.seen), b.place].filter(Boolean).join(' • ')}</T>
              </View>
            </Pressable>
          ))}
          <View style={[row, { borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingVertical: space.xs + 2 }]}>
            <T v="caption" color={colors.textLight}>sightings from eBird</T>
          </View>
        </View>
      ) : null}
      {show ? (
        <View style={{ borderRadius: radius.lg, backgroundColor: colors.surfacePage, overflow: 'hidden', borderWidth: 1, borderColor: colors.borderSubtle }}>
          {hits!.map((h, i) => (
            <Pressable key={h.id} accessibilityRole="button" onPress={() => pick(h)}
              style={[row, i > 0 && { borderTopWidth: 1, borderTopColor: colors.borderSubtle }]}>
              {h.thumb
                ? <Image source={{ uri: h.thumb }} style={{ width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.softNeutralFill }} />
                : <View style={{ width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.softNeutralFill }} />}
              <View style={{ flex: 1, gap: 1 }}>
                <T v="bodyMd">{h.common}</T>
                <T v="bodySm" color={colors.textLight} style={{ fontStyle: 'italic' }}>{h.scientific}</T>
              </View>
            </Pressable>
          ))}
          <View style={[row, { borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingVertical: space.xs + 2 }]}>
            <T v="caption" color={colors.textLight}>names from iNaturalist</T>
          </View>
        </View>
      ) : null}
    </View>
  );
}
