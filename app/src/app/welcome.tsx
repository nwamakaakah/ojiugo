import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { Button, Screen, T } from '../components/ui';
import { EyeLogo } from '../components/illustrations';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Press as Pressable } from '../components/Press';
import { openWebsite } from '../lib/website';
import { useAuth } from '../lib/auth';

export default function Welcome() {
  const { colors } = useTheme();
  const { user } = useAuth();
  if (user) return <Redirect href="/" />;   // already signed in (e.g. pressed back past the diary): straight to it
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <EyeLogo size={150} />
        <View style={{ alignItems: 'center', gap: space.xs }}>
          <T v="displayLg" style={{ textAlign: 'center' }}>ọjịugo</T>
          <T v="bodyMd" color={colors.textSubtle} style={{ textAlign: 'center', maxWidth: 260 }}>your cosy little journal for every feathered friend you meet</T>
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <Button title="start a diary" onPress={() => router.push('/sign-up')} />
        <Button variant="ghost" title="i already have a diary - open it" onPress={() => router.push('/log-in')} />
        <Pressable accessibilityRole="link" onPress={() => openWebsite()} hitSlop={8} style={{ alignSelf: 'center', paddingVertical: space.xs }}>
          <T v="caption" color={colors.textLight}>new here? visit ojiugo.club</T>
        </Pressable>
      </View>
    </Screen>
  );
}
