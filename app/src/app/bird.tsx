import { WholePhoto } from '../components/Photo';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Extrapolation, interpolate, interpolateColor, runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { Press as Pressable } from '../components/Press';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { router, useLocalSearchParams } from 'expo-router';
import { BackLink, T } from '../components/ui';
import { Icon } from '../components/Icon';
import { BirdThumb } from '../components/BirdThumb';
import { Bone, Breathe } from '../components/Skeleton';
import { collection, shortDate, updateEntry, useEntries } from '../lib/entries';
import { nameMystery } from '../lib/naming';
import { speciesInfo } from '../lib/species';
import { useBirdDetails, useOutlook } from '../lib/inat';
import { sameBird, seenAgo, useNearbyBirds } from '../lib/ebird';
import { useBirdSongs } from '../lib/songs';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';

import { Linking } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';

// Bird Info / Songs & Calls (Figma 2012:10542)
export default function Bird() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { name = '', entry: entryId } = useLocalSearchParams<{ name?: string; entry?: string }>();
  const all = useEntries() ?? [];
  const mystery = entryId ? all.find((e) => e.id === entryId) : undefined;
  const s = collection(all).find((x) => x.name.toLowerCase() === name.toLowerCase());
  const own = speciesInfo(name);
  const inat = useBirdDetails(name);           // undefined while looking it up, null if unknown / offline
  const outlook = useOutlook(inat);            // fills in a moment later if it comes from Wikidata
  const nearby = useNearbyBirds();               // null until known (or no location yet)
  const near = (nearby ?? []).find((b) => sameBird(b, name) || (!!inat?.scientific && sameBird(b, inat.scientific)));
  // your own notes win; iNaturalist fills the gaps
  const info = {
    scientific: own.scientific ?? inat?.scientific,
    about: own.about ?? inat?.about,
    // the same four for every bird, from real data: iNaturalist (outlook, family, how often it's seen) and eBird (near you)
    facts: inat
      ? [
          ...(outlook ? [{ label: 'survival outlook', value: outlook }] : []),
          ...(inat.family ? [{ label: 'family', value: inat.family }] : []),
          ...(inat.observed ? [{ label: 'seen worldwide', value: `${count(inat.observed)} times` }] : []),
          ...(nearby ? [{ label: 'near you', value: near ? `seen ${seenAgo(near.seen)}` : 'not reported lately' }] : []),
        ]
      : own.facts ?? [],
    recordings: own.recordings,
  };
  // songs & calls from xeno-canto — asked for once iNaturalist has given us the proper (scientific) name
  const ready = !!own.scientific || inat !== undefined;
  const songs = useBirdSongs(info.scientific, name, !ready);
  // first visit: placeholders until each part has come in (later visits are instant — it's all kept on the phone)
  const loadingInfo = inat === undefined && !own.about;
  const loadingSongs = !own.recordings?.length && songs === undefined;
  const recordings = own.recordings?.length ? own.recordings.map((r) => ({ ...r, url: r.url ?? '', credit: '', licence: '' })) : songs ?? [];
  // one player for the page: tap a recording to play, tap again to pause
  const player = useAudioPlayer(null, { updateInterval: 200 });   // frequent updates, so the progress line moves smoothly
  const status = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<number | null>(null);
  // when a recording ends, rewind it so the next tap plays it from the start
  useEffect(() => { if (status.didJustFinish) { try { player.pause(); player.seekTo(0); } catch { /* nothing to rewind */ } } }, [status.didJustFinish, player]);
  const toggle = (i: number) => {
    const r = recordings[i];
    if (!r?.url) return;
    try {
      if (current === i) { if (status.playing) player.pause(); else player.play(); return; }
      player.replace({ uri: r.url }); player.play(); setCurrent(i);
    } catch { /* couldn't play — leave it */ }
  };
  // reference photos from iNaturalist (each with its credit). The birder's own photos live in "your sightings" below.
  const photos: { uri: string; thumb?: string; credit?: string }[] =
    (inat?.photos ?? []).map((p) => ({ uri: p.url, thumb: p.thumb, credit: p.credit }));
  const [slide, setSlide] = useState(0);
  const slideW = width - space.lg * 2;
  // the dots follow your finger: the long one shrinks as the next one grows
  const pos = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    pos.value = e.contentOffset.x / slideW;
    const i = Math.round(pos.value);
    if (i !== slide) runOnJS(setSlide)(i);
  }, [slideW, slide]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgApp }} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space['3xl'] }}>
        <BackLink to={'/flocks'} />

        <View style={{ gap: space.sm }}>
          {photos.length ? (
            <Animated.ScrollView horizontal pagingEnabled decelerationRate="fast" showsHorizontalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16} style={{ borderRadius: radius.xl }}>
              {photos.map((p, i) => <WholePhoto key={`${p.uri}-${i}`} uri={p.uri} thumb={p.thumb} width={slideW} height={PHOTO_H} radius={radius.xl} />)}
            </Animated.ScrollView>
          ) : loadingInfo ? (
            <Breathe><Bone h={PHOTO_H} r={radius.xl} /></Breathe>
          ) : (
            <View style={[styles.photo, { backgroundColor: colors.softNeutralFill }]}><BirdThumb size={96} /></View>
          )}
          {photos[slide]?.credit ? (
            <T v="caption" color={colors.textLight}>photo {photos[slide].credit} • iNaturalist</T>
          ) : null}
          {photos.length > 1 ? (
            <View style={styles.dots}>
              {photos.map((p, i) => <Dot key={i} i={i} pos={pos} on={colors.actionPrimary} off={colors.borderDefault} />)}
            </View>
          ) : null}
        </View>

        <View style={{ gap: space.xs }}>
          <T v="title" style={{ fontSize: 24 }}>{name}</T>
          {info.scientific ? <T v="bodySm" color={colors.textSubtle} style={{ fontStyle: 'italic' }}>{info.scientific}</T>
            : loadingInfo ? <Breathe style={{ paddingTop: 4 }}><Bone w={140} h={12} /></Breathe> : null}
        </View>

        {loadingSongs ? (
          <Breathe style={{ gap: space.md }}>
            <Bone w={110} h={10} />
            {[0, 1].map((i) => <Bone key={i} h={66} r={radius.lg} />)}
          </Breathe>
        ) : recordings.length ? (
          <View style={{ gap: space.md }}>
            <T v="overline" color={colors.textLight}>songs & calls</T>
            {recordings.map((r, i) => {
              const on = current === i && status.playing;
              const waiting = current === i && !status.isLoaded;
              const active = current === i && status.isLoaded && status.duration > 0;
              const done = active ? Math.min(1, status.currentTime / status.duration) : 0;
              return (
                <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${on ? 'pause' : 'play'} ${r.kind}`} onPress={() => toggle(i)}
                  style={[styles.rec, { backgroundColor: colors.surfacePage, overflow: 'hidden' }]}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.actionPrimary, alignItems: 'center', justifyContent: 'center', paddingLeft: on || waiting ? 0 : 3 }}>
                    {waiting ? <ActivityIndicator size="small" color={colors.textOnPrimary} />
                      : on ? <View style={{ flexDirection: 'row', gap: 4 }}><View style={[styles.bar, { backgroundColor: colors.textOnPrimary }]} /><View style={[styles.bar, { backgroundColor: colors.textOnPrimary }]} /></View>
                      : <Icon name="play" color={colors.textOnPrimary} size={17} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <T v="label">{r.kind}</T>
                    <T v="bodySm" color={colors.textLight}>{[r.place, r.credit && `© ${r.credit}`].filter(Boolean).join(' • ')}</T>
                  </View>
                  <T v="caption" color={active ? colors.textDefault : colors.textLight}>{active && done > 0 ? `${clock(status.currentTime)} / ${r.length}` : r.length}</T>
                  {/* how far through it is: a thin line along the bottom of the card */}
                  {active ? (
                    <View style={[styles.track, { backgroundColor: colors.borderSubtle }]}>
                      <View style={{ width: `${done * 100}%`, height: '100%', backgroundColor: colors.actionPrimary, borderRadius: 2 }} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
            <T v="caption" color={colors.textLight}>recordings via xeno-canto{recordings[0]?.licence ? ` (${recordings[0].licence})` : ''} • songs & calls vary by region</T>
          </View>
        ) : null}

        {loadingInfo ? (
          <Breathe style={{ gap: space.xl }}>
            <View style={{ gap: space.md }}>
              <Bone w={60} h={10} />
              <Bone h={14} /><Bone h={14} /><Bone h={14} /><Bone w="70%" h={14} />
            </View>
            <View style={{ gap: space.md }}>
              <Bone w={90} h={10} />
              <View style={styles.facts}>{[0, 1, 2, 3].map((i) => <Bone key={i} w="47.5%" h={110} r={radius.lg} />)}</View>
            </View>
          </Breathe>
        ) : null}

        {info.about ? (
          <View style={{ gap: space.md }}>
            <T v="overline" color={colors.textLight}>about</T>
            <T v="bodyLg" style={{ fontSize: 17, lineHeight: 28 }}>{info.about}</T>
            {!own.about && inat?.wikipedia ? (
              <Pressable accessibilityRole="link" onPress={() => Linking.openURL(inat.wikipedia!)} style={{ alignSelf: 'flex-start' }}>
                <T v="caption" color={colors.textLight}>from Wikipedia • <T v="caption" color={colors.textInteractive}>read more</T></T>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {info.facts?.length ? (
          <View style={{ gap: space.md }}>
            <T v="overline" color={colors.textLight}>quick facts</T>
            <View style={styles.facts}>
              {info.facts.map((f) => (
                <View key={f.label} style={[styles.fact, { backgroundColor: colors.surfacePage }]}>
                  <T v="caption" color={colors.textSubtle} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>{f.label}</T>
                  <T v="bodyLg" style={{ fontSize: 17 }}>{f.value}</T>
                </View>
              ))}
            </View>
            {near ? <T v="caption" color={colors.textLight}>reported at {near.place} • sightings from eBird</T> : null}
          </View>
        ) : null}

        {s ? (
          <View style={{ gap: space.md }}>
            <T v="overline" color={colors.textLight}>your sightings <T v="caption" color={colors.textLight} style={{ textTransform: 'none', letterSpacing: 0 }}>• {s.seen} sighted so far</T></T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md }}>
              {s.entries.map((e) => (
                <View key={e.id} style={{ gap: space.sm, width: 110 }}>
                  <BirdThumb uri={e.photo} focus={e.photoFocus} size={110} r={radius.lg} />
                  <T v="caption" color={colors.textSubtle}>{shortDate(e.createdAt).toLowerCase()}{e.place ? ` • ${e.place}` : ''}</T>
                </View>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>
      {mystery ? (
        <View style={[styles.decide, { borderTopColor: colors.borderSubtle, backgroundColor: colors.bgApp }]}>
          <View style={{ flex: 1 }}><T v="ui" color={colors.textSubtle}>is this your {shortDate(mystery.createdAt).toLowerCase()} bird?</T></View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Pressable accessibilityRole="button" style={styles.no} onPress={async () => { await updateEntry(mystery.id, { suggestion: undefined, rejected: [...(mystery.rejected ?? []), name] }); router.replace({ pathname: '/mystery-result', params: { id: mystery.id, found: '0' } }); }}><T v="button" color={colors.textSubtle}>not my bird</T></Pressable>
            <Pressable accessibilityRole="button" style={[styles.yes, { backgroundColor: colors.actionPrimary }]} onPress={() => nameMystery(mystery, name)}><T v="button" color={colors.textOnPrimary}>that’s my bird</T></Pressable>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

// 48213 → "48k", 1520 → "1.5k", 312 → "312"
// 75.4 → "1:15"
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// tall enough for upright birds on a perch, still shows wide shots well
const PHOTO_H = 280;

const count = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}m` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k` : String(n));

function Dot({ i, pos, on, off }: { i: number; pos: SharedValue<number>; on: string; off: string }) {
  const st = useAnimatedStyle(() => {
    const near = interpolate(Math.abs(pos.value - i), [0, 1], [1, 0], Extrapolation.CLAMP);
    return { width: 8 + 24 * near, backgroundColor: interpolateColor(near, [0, 1], [off, on]) };
  });
  return <Animated.View style={[styles.dot, st]} />;
}

const styles = StyleSheet.create({
  photo: { height: PHOTO_H, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  rec: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  bar: { width: 4, height: 14, borderRadius: 2 },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  decide: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.lg, borderTopWidth: StyleSheet.hairlineWidth },
  no: { paddingHorizontal: space.md, paddingVertical: space.md },
  yes: { paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.pill, overflow: 'hidden' },
  fact: { width: '47.5%', minHeight: 110, padding: space.lg, borderRadius: radius.lg, justifyContent: 'space-between' },
});
