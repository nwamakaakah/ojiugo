import { router, type Href } from 'expo-router';

/**
 * Start a fresh history at `to` — for moments like signing in or out, or finishing setup,
 * so "back" (the browser's, Android's, or ours) never returns to the welcome or log-in screens.
 */
export function startFresh(to: Href) {
  try { if (router.canDismiss()) router.dismissAll(); } catch { /* nothing to clear */ }
  router.replace(to);
}

/** Go back if there's somewhere to go back to; otherwise to the screen this one belongs under. */
export function goBack(fallback: Href = '/') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
