import { useEffect, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { Press as Pressable } from '../components/Press';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { BackLink, T } from '../components/ui';
import { Group, Row, ToggleRow } from '../components/settings';
import { useToast } from '../components/Toast';
import { useAuth } from '../lib/auth';
import { openWebsite } from '../lib/website';
import { countryByName, SEASON_NAME } from '../lib/countries';
import { storage } from '../lib/storage';
import { askForPermission, refreshReminders } from '../lib/reminders';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';
import { startFresh } from '../lib/nav';

export const PRIVACY_URL = 'https://ojiugo.club/privacy';

// Settings / Account — "nestkeeping" (Figma 2012:10112)
export default function Settings() {
  const { colors, lightMode } = useTheme();
  const { user, signOut } = useAuth();
  const toast = useToast();
  const [notify, setNotify] = useState(true);
  useEffect(() => { storage.get('ojiugo.notifications', true).then(setNotify); }, []);

  const c = countryByName(user?.country);
  const seasons = c ? (c.seasons.includes('wet') ? 'rainy, dry' : c.seasons.map((s) => SEASON_NAME[s]).join(', ')) : '';
  const look = lightMode === 'auto' ? 'by the clock' : lightMode;

  const toggleNotify = async (v: boolean) => {
    setNotify(v);
    if (v && Platform.OS !== 'web' && !(await askForPermission())) {
      // the phone said no (or was told not to ask again): switch back off and say where to change it
      setNotify(false); await storage.set('ojiugo.notifications', false);
      toast({ text: 'allow notifications for ọjịugo in your phone’s settings', kind: 'bell', tone: 'off' });
      return;
    }
    await storage.set('ojiugo.notifications', v);
    refreshReminders();
    toast({ text: v ? 'notifications turned on' : 'notifications turned off', kind: 'bell', tone: v ? 'on' : 'off' });
  };
  const confirmDelete = () => router.push('/goodbye');


  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgApp }} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.xl }}>
        <View style={{ gap: space.sm }}>
          <BackLink to={'/me'} />
          <T v="displayLg" style={{ fontSize: 26, lineHeight: 30 }}>nestkeeping</T>
        </View>

        <Group title="account">
          <Row label="name" value={user?.name?.toLowerCase() || '—'} />
          <Row label="country • seasons" value={c ? `${c.name.toLowerCase()} • ${seasons}` : 'choose where you bird'} onPress={() => router.push({ pathname: '/country', params: { mode: 'settings' } })} />
          <Row label="email address" value={user?.email} />
          <Row label="password" value="••••••••" onPress={() => router.push('/change-password')} />
        </Group>

        <Group title="preferences">
          {/* reminders are scheduled by the phone app; a browser can't keep them, so the web app leaves the switch out */}
          {Platform.OS !== 'web' ? <ToggleRow title="notifications" value={notify} onChange={toggleNotify} /> : null}
          <Row label="theme" value={look} onPress={() => router.push('/settings-theme')} />
        </Group>

        <Group title="about">
          <Row title="data & credits" sub="xeno-canto • inat • ebird" />
          <Row title="ọjịugo website" sub="ojiugo.club" onPress={() => openWebsite()} />
          <Row title="privacy" onPress={() => openWebsite('/privacy')} />
        </Group>

        <View style={{ gap: space.lg, marginTop: space.lg }}>
          <Pressable accessibilityRole="button" onPress={async () => { await signOut(); startFresh('/welcome'); }}
            style={({ pressed }) => ({ height: 48, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderDefault, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <T v="ui">sign out</T>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={confirmDelete} style={{ alignSelf: 'center', padding: space.sm }}>
            <T v="ui" color={colors.textCritical}>delete account</T>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
