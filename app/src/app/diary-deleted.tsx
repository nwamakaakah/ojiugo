import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Screen, T } from '../components/ui';
import { LeafyNest } from '../components/illustrations';
import { CLOSING_DAYS } from '../lib/auth';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { startFresh } from '../lib/nav';

// Offboarding — done. Uses the "success-diary-deleted" illustration from Figma (2012:12356),
// in the same layout as the other confirmations.
export default function DiaryDeleted() {
  const { colors } = useTheme();
  const { until } = useLocalSearchParams<{ until?: string }>();
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <LeafyNest width={220} />
        <View style={{ alignItems: 'center', gap: space.xs, paddingHorizontal: space.xl }}>
          <T v="displayLg" style={{ textAlign: 'center', fontSize: 26, lineHeight: 30 }}>your diary is put away</T>
          <T v="bodySm" color={colors.textSubtle} style={{ textAlign: 'center' }}>
            {`we’ll keep it safe ${until ? `until ${until}` : `for ${CLOSING_DAYS} days`} — open ọjịugo with the same email to bring it back. after that, it’s cleared for good. thank you for birding with us`}
          </T>
        </View>
      </View>
      <Button title="back to the start" arrow={false} onPress={() => startFresh('/welcome')} />
    </Screen>
  );
}
