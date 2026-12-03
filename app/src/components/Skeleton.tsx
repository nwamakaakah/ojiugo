import { useEffect, type ReactNode } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { radius as R } from '../theme/tokens';

/** A soft placeholder shape that gently breathes while the real thing loads. */
export function Bone({ w = '100%', h = 14, r = R.sm, style }: { w?: DimensionValue; h?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[{ width: w, height: h, borderRadius: r, backgroundColor: colors.borderDefault }, style]} />;
}

/** Wrap a group of Bones: they all breathe together (one animation for the group). */
export function Breathe({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  // breathes between clearly there and faint, on the page background
  const o = useSharedValue(0.7);
  useEffect(() => {
    o.value = withRepeat(withTiming(0.3, { duration: 750, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(o);
  }, [o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View accessibilityLabel="loading" style={[st, style]}>{children}</Animated.View>;
}
