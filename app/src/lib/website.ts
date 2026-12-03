import { Linking, Platform } from 'react-native';

/** ọjịugo's website. */
export const WEBSITE = 'https://ojiugo.club';

/** Open a page of the website: in the web app it takes over the same tab (no stray tabs); on phones it opens the browser. */
export function openWebsite(path = '') {
  const url = WEBSITE + path;
  // (from inside the desktop phone frame, the whole page goes — not just the little phone)
  if (Platform.OS === 'web') (window.top ?? window).location.assign(url);
  else Linking.openURL(url).catch(() => {});
}
