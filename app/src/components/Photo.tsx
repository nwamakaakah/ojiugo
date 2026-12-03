import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ImageStyle } from 'react-native';

export type Focus = { x: number; y: number };

/**
 * A bird photo that fills its frame without losing the bird: it crops around the spot the birder
 * tapped (the "focus") instead of always cutting from the middle.
 */
export function Photo({ uri, focus, style, fit = 'cover' }: { uri: string; focus?: Focus; style?: StyleProp<ImageStyle>; fit?: 'cover' | 'contain' }) {
  const f = focus ?? { x: 0.5, y: 0.5 };
  return (
    <Image source={{ uri }} style={style} contentFit={fit} transition={160}
      contentPosition={{ left: `${Math.round(f.x * 100)}%`, top: `${Math.round(f.y * 100)}%` }}
      accessibilityIgnoresInvertColors />
  );
}

/**
 * A reference photo shown whole — never cropped, so no bird loses its head or tail. Any spare space around it
 * is filled with a soft, blurred copy of the same picture (from the small thumbnail, so it costs almost nothing).
 */
export function WholePhoto({ uri, thumb, width, height, radius = 0 }: { uri: string; thumb?: string; width: number; height: number; radius?: number }) {
  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: '#d9d3c4' }}>
      <Image source={{ uri: thumb ?? uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={22} accessibilityIgnoresInvertColors />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(34, 29, 23, 0.10)' }]} />
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" transition={160} accessibilityIgnoresInvertColors />
    </View>
  );
}
