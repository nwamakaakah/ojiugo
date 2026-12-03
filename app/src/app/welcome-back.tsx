import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Screen, T } from '../components/ui';
import { Sparkles } from '../components/illustrations';
import { useToast } from '../components/Toast';
import { clearsOn, useAuth } from '../lib/auth';
import { forgetThisPhone } from '../lib/sync';
import { longDate } from '../lib/entries';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { startFresh } from '../lib/nav';

// Opened a closed diary within its 30 days: bring it back, or leave it closed
export default function WelcomeBack() {
  const { colors } = useTheme();
  const toast = useToast();
  const { user, reopenDiary, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const until = user?.closingAt ? longDate(clearsOn(user.closingAt).toISOString()) : undefined;

  const reopen = async () => {
    setBusy(true);
    const r = await reopenDiary();
    setBusy(false);
    if (r.error) return toast({ text: r.error });
    startFresh('/');
  };
  const leave = async () => { await forgetThisPhone().catch(() => {}); await signOut(); startFresh('/welcome'); };

  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <Sparkles width={190} />
        <View style={{ alignItems: 'center', gap: space.xs, paddingHorizontal: space.xl }}>
          <T v="displayLg" style={{ textAlign: 'center', fontSize: 26, lineHeight: 30 }}>welcome back</T>
          <T v="bodySm" color={colors.textSubtle} style={{ textAlign: 'center' }}>
            {`your diary is still here, resting${until ? ` until ${until}` : ''}. would you like it back?`}
          </T>
        </View>
      </View>
      <View style={{ gap: space.md }}>
        <Button title="bring my diary back" arrow={false} onPress={reopen} loading={busy} />
        <Button variant="ghost" title="keep it closed" onPress={leave} />
      </View>
    </Screen>
  );
}
