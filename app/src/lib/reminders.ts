import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { loadEntries, type Entry } from './entries';
import { storage } from './storage';

/**
 * Gentle reminders, scheduled on the phone itself (no server), mirroring the Calls screen:
 *   • a mystery bird still waiting for its name — 2 days after it was saved, 6:30 pm
 *   • a quick scribble still waiting for its fuller story — 2 days after, 7 pm
 *   • the dawn chorus — the coming Saturday, 7 am, only if no bird has been logged in the past week
 * They're re-planned whenever the diary changes or the app opens, so a bird you've since named never nags.
 * All of it follows the "notifications" switch in settings.
 */
const KEY = 'ojiugo.notifications';
const TAG = 'ojiugo-reminder';
const DAY = 86_400_000;

// show reminders as a banner even while the app is open (phones only)
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

export const notificationsWanted = () => storage.get<boolean>(KEY, true);

/** Ask the phone for permission. Returns whether we're allowed to send reminders. */
export async function askForPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', {
      name: 'reminders', importance: Notifications.AndroidImportance.DEFAULT, vibrationPattern: [0, 120], lightColor: '#5B624A',
    }).catch(() => {});
  }
  const now = await Notifications.getPermissionsAsync();
  if (now.granted) return true;
  if (!now.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

const savedAt = (e: Entry) => { const t = Number(e.id.split('-')[0]); return Number.isFinite(t) && t > 1e12 ? t : new Date(e.createdAt).getTime(); };
const at = (base: number, days: number, hour: number, minute = 0) => {
  const d = new Date(base + days * DAY); d.setHours(hour, minute, 0, 0); return d;
};
const weekday = (t: number) => new Date(t).toLocaleDateString('en-GB', { weekday: 'long' }).toLowerCase();

let planning: Promise<void> | null = null;
/** Re-plan every reminder from the diary as it is now. Safe to call often. */
export function refreshReminders() {
  if (Platform.OS === 'web') return Promise.resolve();
  planning = (planning ?? Promise.resolve()).then(plan).catch(() => {});
  return planning;
}

async function plan() {
  // clear ours, keep anything else
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter((n) => n.content.data?.tag === TAG).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (!(await notificationsWanted())) return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;

  const entries = await loadEntries();
  const now = Date.now();
  const soon = (d: Date) => d.getTime() > now + 60_000;
  const schedule = (date: Date, title: string, body: string, url: string) =>
    Notifications.scheduleNotificationAsync({
      content: { title, body, data: { tag: TAG, url }, ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) },
    });

  // 1. mystery birds still waiting for a name
  const mysteries = entries.filter((e) => !e.species);
  if (mysteries.length) {
    const newest = Math.max(...mysteries.map(savedAt));
    let when = at(newest, 2, 18, 30);
    if (!soon(when)) when = at(now, 1, 18, 30);        // already past: a single nudge tomorrow evening
    const n = mysteries.length;
    await schedule(when, n === 1 ? 'a mystery bird is waiting' : `${n} mystery birds are waiting`,
      'name them whenever you’re ready — no pressure', '/name');
  }

  // 2. quick scribbles still waiting for their fuller story
  const scribbles = entries.filter((e) => e.kind === 'scribble');
  if (scribbles.length) {
    const newest = Math.max(...scribbles.map(savedAt));
    const when = at(newest, 2, 19);
    if (soon(when)) {
      await schedule(when, 'your scribble is waiting',
        `you jotted down a bird on ${weekday(newest)} — tell its fuller story?`, '/scribbles');
    }
  }

  // 3. the dawn chorus — this coming Saturday, if the diary's been quiet this week
  const lastLogged = entries.length ? Math.max(...entries.map(savedAt)) : 0;
  const sat = new Date(now); sat.setDate(sat.getDate() + ((6 - sat.getDay() + 7) % 7 || 7)); sat.setHours(7, 0, 0, 0);
  if (now - lastLogged > 5 * DAY || sat.getTime() - lastLogged > 7 * DAY) {
    await schedule(sat, 'the dawn chorus is on', 'a good morning to step outside and look up', '/scribble');
  }
}

/** After the first bird is saved, ask once (if they haven't switched notifications off). */
export async function askOnceAfterSaving() {
  if (Platform.OS === 'web' || !(await notificationsWanted())) return;
  if (await storage.get<boolean>('ojiugo.notifications.asked', false)) return refreshReminders();
  await storage.set('ojiugo.notifications.asked', true);
  await askForPermission().catch(() => false);
  return refreshReminders();
}

/** Tapping a reminder opens the right screen. Call once at the root. */
export function listenForTaps() {
  if (Platform.OS === 'web') return () => {};
  const go = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === 'string') setTimeout(() => router.push(url as never), 300);
  };
  Notifications.getLastNotificationResponseAsync().then(go).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(go);
  return () => sub.remove();
}
