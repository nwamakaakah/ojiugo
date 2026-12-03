import { Photo } from './Photo';
import { StyleSheet, View } from 'react-native';
import { Press as Pressable } from './Press';
import { SvgXml } from 'react-native-svg';
import { BlurView } from 'expo-blur';
import { Image, Platform } from 'react-native';
import { leafXml } from './leafArt';
import { router } from 'expo-router';
import { T } from './ui';
import { Rise } from './motion';
import { shortDate, type Entry } from '../lib/entries';
import { primitives, radius, sand, space } from '../theme/tokens';

const TONES = ['plum', 'rose', 'olive', 'clay'] as const;
// Figma: Noise · Mono · size 0.7 · density 62% · #E9E3D3 — drawn into an image so phones don't have to make it
const grain = require('../../assets/images/grain.png');

/** Shelf card for one diary page (Figma: Entries / Grid View & List View). */
export function EntryCard({ entry, index, wide }: { entry: Entry; index: number; wide?: boolean }) {
  const toneName = TONES[index % TONES.length];
  const tone = primitives[toneName];
  return (
    <Rise i={index} style={[{ flex: 1 }, !wide && { maxWidth: '48.5%' }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${entry.species ?? 'mystery bird'}, ${shortDate(entry.createdAt)}`}
      onPress={() => router.push({ pathname: '/entry', params: { id: entry.id } })}
      style={[styles.card, { width: '100%', height: 200, backgroundColor: tone['700'] }]}>
      {entry.photo ? <Photo uri={entry.photo} focus={entry.photoFocus} style={StyleSheet.absoluteFill} />
        : (
          // no photo: the card's colour with Figma's noise, and the foliage filling the card (spilling past its edges)
          <>
            <Image source={grain} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} />
            {wide ? (
              // a wide card: two clumps of foliage (the second one mirrored), so it isn't one leaf blown up and cropped
              <>
                <View style={{ position: 'absolute', top: 8, bottom: 0, left: -16, width: 220 }}><SvgXml xml={leafXml} width="100%" height="100%" preserveAspectRatio="xMidYMax meet" /></View>
                <View style={{ position: 'absolute', top: 8, bottom: 0, right: -16, width: 220, transform: [{ scaleX: -1 }] }}><SvgXml xml={leafXml} width="100%" height="100%" preserveAspectRatio="xMidYMax meet" /></View>
              </>
            ) : <View style={styles.art}><SvgXml xml={leafXml} width="100%" height="100%" preserveAspectRatio="xMidYMax slice" /></View>}
          </>
        )}
      {/* the name sits on a frosted strip, straight edges, full width */}
      <View style={styles.band}>
        {Platform.OS !== 'android' ? <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} /> : null}
        {/* a light, sandy frost over the blur (Android has no blur here, so it gets a fuller wash of the card's colour) */}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'android' ? `${tone['600']}eb` : 'rgba(34,29,23,0.2)' }]} />
        <T v="label" color={sand['25']} numberOfLines={2}>{entry.species ?? 'Mystery bird'}</T>
        <T v="caption" color={sand['100']} numberOfLines={2}>{[shortDate(entry.createdAt), entry.place].filter(Boolean).join('  •  ')}</T>
      </View>
    </Pressable>
    </Rise>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, overflow: 'hidden', justifyContent: 'flex-end' },
  art: { position: 'absolute', left: 0, right: 0, bottom: 0, top: 8 },
  band: { minHeight: '38%', justifyContent: 'flex-end', padding: space.md, paddingBottom: space.md + 2, gap: 4, overflow: 'hidden' },
});
