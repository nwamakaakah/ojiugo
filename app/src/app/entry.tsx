import { Photo } from '../components/Photo';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Press as Pressable } from '../components/Press';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { captureRef } from 'react-native-view-shot';
import { cardLine, useBirdDetails } from '../lib/inat';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { BackLink, T } from '../components/ui';
import { Rise } from '../components/motion';
import { BirdThumb } from '../components/BirdThumb';
import { BirdieCard, type CardStyle } from '../components/BirdieCard';
import { Choice } from '../components/form';
import { FeelingChip, Stamp } from '../components/form';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/Confirm';
import { Scrim } from '../components/Scrim';
import { cue } from '../lib/feedback';
import { BREEDING, deleteEntry, stampTime, useEntry } from '../lib/entries';
import { speciesInfo } from '../lib/species';
import { SEASON_NAME } from '../lib/countries';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';

// Entry / Detail — Identified Bird · Mystery Bird (Compact/Full) + Share Page (Figma 2012:5548 / 5315 / 5806 / 10936)
export default function EntryDetail() {
  const { colors } = useTheme();
  const toast = useToast();
  const { width: winW } = useWindowDimensions();
  const confirm = useConfirm();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const e = useEntry(id);
  const [sharing, setSharing] = useState(false);
  const [look, setLook] = useState<CardStyle>('leafy');
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  // the card's short line comes from the bird's real description (iNaturalist / Wikipedia); your own words if there's none
  const details = useBirdDetails(e?.species ?? undefined);
  const fromInfo = cardLine(details);
  const line = fromInfo ? fromInfo.charAt(0).toUpperCase() + fromInfo.slice(1) : undefined;
  // web: the card picture is made as soon as the card is on screen (and again if the look changes), so tapping
  // "download card" can open the share sheet straight away — browsers only allow that right after a tap
  const prepared = useRef<Promise<string> | null>(null);
  useEffect(() => {
    prepared.current = null;
    if (Platform.OS !== 'web' || !sharing) return;
    const t = setTimeout(() => { prepared.current = cardPicture(cardRef.current as unknown as HTMLElement); prepared.current.catch(() => {}); }, 700);
    return () => clearTimeout(t);
  }, [sharing, look]);
  if (!e) return <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgApp, padding: space.lg }}><BackLink to={'/entries'} />{e === null ? <T v="bodyMd" style={{ marginTop: space.xl }}>this page isn’t in your diary any more</T> : null}</SafeAreaView>;

  const named = !!e.species;
  const info = named ? speciesInfo(e.species!) : {};
  const sections = [['my description', e.describe ?? e.note], ['my feelings', e.more]].filter(([, v]) => v) as [string, string][];
  const sing = BREEDING.find(([c]) => c === e.breeding?.[0]);

  const tear = async () => {
    const ok = await confirm({ title: 'tear this page out?', body: 'this can’t be undone — the sighting and its page are gone for good', cancel: 'keep it', confirm: 'yes, tear it out', tone: 'critical' });
    if (ok) { cue('tear'); await deleteEntry(e.id); router.replace('/torn'); }
  };
  // in a browser: iPhones and most Androids get the share sheet (with "Save Image"); computers download the file
  const saveOnWeb = async () => {
    const dataUrl = await (prepared.current ?? cardPicture(cardRef.current as unknown as HTMLElement));
    const name = `ọjịugo-${(e.species || 'mystery bird').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    const blob = await (await fetch(dataUrl)).blob();
    const file = new File([blob], name, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: 'my birdie card' }); setSharing(false); return; }
      catch (err) { if ((err as Error)?.name === 'AbortError') return; }   // closed the share sheet; anything else → plain download
    }
    const a = document.createElement('a'); a.href = dataUrl; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setSharing(false);
    setTimeout(() => router.push('/stamp-saved'), 350);
  };
  const download = async () => {
    try {
      if (Platform.OS === 'web') { await saveOnWeb(); return; }
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
      // save straight to Photos; if the phone won't allow that (e.g. in Expo Go), open the share sheet instead,
      // where "Save image" and WhatsApp etc. are one tap away
      let saved = false;
      try {
        const perm = await MediaLibrary.requestPermissionsAsync(true, ['photo']);
        if (perm.granted) { await MediaLibrary.saveToLibraryAsync(uri); saved = true; }
      } catch { saved = false; }
      if (!saved) {
        if (!(await Sharing.isAvailableAsync())) return toast({ text: 'allow photo access to save your card' });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'save your birdie card', UTI: 'public.png' });
      }
      setSharing(false);
      if (saved) setTimeout(() => router.push('/stamp-saved'), 350);
    } catch (err) { console.error('[ọjịugo] card save failed', err); toast({ text: 'couldn’t save the card — try again?' }); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgApp }} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space['3xl'] }}>
        <BackLink to={'/entries'} />
        <Rise delay={60}>
        <View style={[styles.page, { backgroundColor: colors.surfacePage, shadowColor: colors.shadow }]}>
          <View style={[styles.tape, { backgroundColor: colors.softNeutralFill }]} />
          {e.photo ? <Photo uri={e.photo} focus={e.photoFocus} style={styles.photo} /> : <View style={[styles.photo, { backgroundColor: colors.softNeutralFill, alignItems: 'center', justifyContent: 'center' }]}>{named ? <BirdThumb size={80} /> : null}</View>}

          <View style={styles.titleRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="title" style={{ fontSize: 22 }}>{e.species ?? 'Mystery bird'}</T>
              <T v="caption" color={colors.textSubtle}>{named ? info.scientific ?? '' : 'come back and identify later'}</T>
            </View>
            <Pressable accessibilityRole="button" onPress={() => (named ? setSharing(true) : router.push({ pathname: '/name', params: { id: e.id } }))}
              style={[styles.pill, { borderColor: colors.borderDefault }]}>
              <T v="ui">{named ? 'share card' : 'identify bird'}</T>
            </Pressable>
          </View>

          <View style={styles.wrap}>
            <Stamp label={stampTime(e.createdAt)} />
            {e.place ? <Stamp label={e.place} /> : null}
            {e.count ? <Stamp label={e.count} /> : null}
          </View>
          <View style={styles.wrap}>
            {sing ? <View style={[styles.code, { backgroundColor: colors.softInteractiveFill, borderColor: colors.iconDefault }]}><T v="label">{sing[0]}</T><T v="ui" color={colors.textSubtle}>{sing[1]}</T></View> : null}
            {e.season ? <Stamp label={SEASON_NAME[e.season]} /> : null}
            {(e.feelings ?? []).map((f) => <FeelingChip key={f} feeling={f} on />)}
          </View>

          {sections.map(([label, text]) => (
            <View key={label} style={{ gap: space.sm, marginTop: space.lg }}>
              <T v="overline" color={colors.textSubtle}>{label}</T>
              <T v="bodyLg" style={{ fontSize: 17, lineHeight: 27 }}>{text}</T>
            </View>
          ))}

          <View style={[styles.rule, { borderColor: colors.borderDefault }]} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/write', params: { id: e.id, rewrite: '1' } })} hitSlop={8}><T v="ui" color={colors.textSubtle}>rewrite this page</T></Pressable>
            <Pressable accessibilityRole="button" onPress={tear} hitSlop={8}><T v="ui" color={colors.textCritical}>tear it out</T></Pressable>
          </View>

          <Pressable accessibilityRole="button" onPress={() => (named ? router.push({ pathname: '/bird', params: { name: e.species! } }) : router.push({ pathname: '/name', params: { id: e.id } }))}
            style={[styles.learn, { backgroundColor: colors.softInteractiveFill }]}>
            <T v="button" color={colors.softInteractiveLabel}>{named ? 'learn about your bird' : 'identify your bird'}</T>
          </Pressable>
        </View>
        </Rise>
      </ScrollView>

      {/* Entry / Detail - Identified Bird - Share Page (Figma 2012:10936) */}
      <Modal visible={sharing} transparent animationType="slide" onRequestClose={() => setSharing(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Scrim />
          <View style={{ backgroundColor: colors.surfacePage, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden', maxHeight: '96%' }}>
            <View style={{ paddingHorizontal: space.lg, paddingTop: 28, paddingBottom: 18, borderBottomWidth: 1, borderColor: colors.borderSubtle }}>
              <T v="displayLg" style={{ fontSize: 25, lineHeight: 30 }}>share your birdie card with others</T>
            </View>
            <ScrollView bounces={false}>
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.sm, paddingVertical: space.md }}>
                <Choice label="leafy" on={look === 'leafy'} onPress={() => setLook('leafy')} />
                <Choice label="torn page" on={look === 'torn'} onPress={() => setLook('torn')} />
              </View>
              <View ref={cardRef} collapsable={false}><BirdieCard entry={e} width={winW} look={look} blurb={line} /></View>
            </ScrollView>
            <SafeAreaView edges={['bottom']} style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md }}>
              <Pressable accessibilityRole="button" onPress={() => setSharing(false)} style={[styles.sheetBtn, { borderWidth: 1, borderColor: colors.borderDefault }]}><T v="button">close</T></Pressable>
              <Pressable haptic accessibilityRole="button" onPress={download} style={[styles.sheetBtn, { backgroundColor: colors.actionPrimary }]}><T v="button" color={colors.textOnPrimary}>download card</T></Pressable>
            </SafeAreaView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { marginTop: space.lg, padding: space.lg, borderRadius: radius.sm, gap: space.md, shadowOpacity: 1, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  tape: { position: 'absolute', top: 4, alignSelf: 'center', width: 64, height: 22, zIndex: 1, opacity: 0.9 },
  photo: { width: '100%', height: 230, borderRadius: radius.xl },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, marginTop: space.md },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, height: 36, justifyContent: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  code: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, height: 44, borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed' },
  rule: { borderTopWidth: 1, borderStyle: 'dotted', marginTop: space.xl, paddingTop: space.sm },
  learn: { height: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginTop: space.lg },
  sheetBtn: { flex: 1, height: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});

/** Web only: the card as a PNG (data URL), drawn at phone-screen sharpness. Photos are fetched with CORS so the picture can be saved. */
async function cardPicture(node: HTMLElement | null): Promise<string> {
  if (!node) throw new Error('card not on screen');
  const html2canvas = (await import('html2canvas-pro')).default;
  const canvas = await html2canvas(node, { useCORS: true, backgroundColor: null, logging: false, scale: Math.max(2, window.devicePixelRatio || 1) });
  return canvas.toDataURL('image/png');
}
