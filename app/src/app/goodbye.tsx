import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { BackLink, Button, Screen, T } from '../components/ui';
import { Choice, Line, SectionLabel } from '../components/form';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';

const GOODBYE_REASONS = [
  'i’m not birding much these days',
  'it’s not quite what i hoped for',
  'something wasn’t working',
  'i’m worried about my data',
  'i’m using another app',
  'something else',
];

// Offboarding, step 1 of 2 — why they're leaving (optional, kept anonymously)
export default function Goodbye() {
  const { colors } = useTheme();
  const [reasons, setReasons] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const toggle = (r: string) => setReasons((l) => (l.includes(r) ? l.filter((x) => x !== r) : [...l, r]));
  const next = () => router.push({ pathname: '/goodbye-confirm', params: { reasons: JSON.stringify(reasons), note } });

  return (
    <Screen scroll>
      <View style={{ gap: space.sm }}>
        <BackLink to={'/settings'} />
        <T v="displayLg" style={{ fontSize: 26, lineHeight: 30 }}>before you go</T>
        <T v="bodyMd" color={colors.textSubtle}>what made you want to close your diary? it helps us make ọjịugo better for every birder</T>
      </View>

      <View style={{ gap: space.md, marginTop: space.xl }}>
        <SectionLabel note="pick any">WHY ARE YOU LEAVING?</SectionLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {GOODBYE_REASONS.map((r) => <Choice key={r} label={r} on={reasons.includes(r)} onPress={() => toggle(r)} />)}
        </View>
      </View>

      <View style={{ gap: space.xs, marginTop: space.xl }}>
        <SectionLabel note="if you’d like">ANYTHING ELSE TO TELL US?</SectionLabel>
        <Line value={note} onChangeText={setNote} placeholder="we read every word" multiline maxLength={1000} />
      </View>

      <View style={{ flex: 1, minHeight: space['3xl'] }} />
      <View style={{ gap: space.md }}>
        <Button title="continue" onPress={next} />
        <Button variant="ghost" title="keep my diary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))} />
      </View>
    </Screen>
  );
}
