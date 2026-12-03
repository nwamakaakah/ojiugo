import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { BackLink, Button, Screen, T } from '../components/ui';
import { Line, SectionLabel } from '../components/form';
import { useToast } from '../components/Toast';
import { CLOSING_DAYS, clearsOn, useAuth } from '../lib/auth';
import { longDate } from '../lib/entries';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';
import { startFresh } from '../lib/nav';

// Offboarding, step 2 of 2 — what happens next, and type "delete" to confirm
export default function GoodbyeConfirm() {
  const { colors } = useTheme();
  const toast = useToast();
  const { user, closeDiary } = useAuth();
  const p = useLocalSearchParams<{ reasons?: string; note?: string }>();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = typed.trim().toLowerCase() === 'delete';
  const until = longDate(clearsOn(new Date().toISOString()).toISOString());

  const points = [
    'your diary is put away straight away — it won’t open on any phone',
    `we keep it safe for ${CLOSING_DAYS} days in case you change your mind. open ọjịugo with ${user?.email ?? 'this email'} and it all comes back`,
    'until then, this email stays with your diary, so it can’t be used to start a new one',
    `after ${until}, every page and photo is cleared for good, and the email is free to use again`,
  ];

  const close = async () => {
    let reasons: string[] = [];
    try { reasons = JSON.parse(p.reasons ?? '[]'); } catch { /* none picked */ }
    setBusy(true);
    const r = await closeDiary(reasons, p.note);
    setBusy(false);
    if (r.error) return toast({ text: r.error });
    startFresh({ pathname: '/diary-deleted', params: { until } });
  };

  return (
    <Screen scroll>
      <View style={{ gap: space.sm }}>
        <BackLink to={'/goodbye'} />
        <T v="displayLg" style={{ fontSize: 26, lineHeight: 30 }}>close your diary?</T>
        <T v="bodyMd" color={colors.textSubtle}>here’s what happens next</T>
      </View>

      <View style={{ gap: space.md, marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surfacePage }}>
        {points.map((t) => (
          <View key={t} style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 9, backgroundColor: colors.iconSubtle }} />
            <T v="bodyMd" color={colors.textSubtle} style={{ flex: 1 }}>{t}</T>
          </View>
        ))}
      </View>

      <View style={{ gap: space.xs, marginTop: space.xl }}>
        <SectionLabel>TYPE “DELETE” TO CONFIRM</SectionLabel>
        <Line value={typed} onChangeText={setTyped} placeholder="delete" autoCapitalize="none" autoCorrect={false} autoComplete="off"
          onSubmitEditing={() => ready && close()} returnKeyType="done" accessibilityLabel="type delete to confirm" />
      </View>

      <View style={{ flex: 1, minHeight: space['3xl'] }} />
      <View style={{ gap: space.md }}>
        <Button variant="critical" title="delete my diary" arrow={false} onPress={close} disabled={!ready} loading={busy} />
        <Button variant="ghost" title="keep my diary" onPress={() => router.dismissTo('/settings')} />
      </View>
    </Screen>
  );
}
