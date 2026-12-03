// Where waitlist and newsletter emails go: a Google Sheet, through a tiny Google Apps Script web app.
// Setup steps are in google-sheet/README.md. Paste the web app URL (it ends in /exec) below.
export const SHEET_URL = 'https://script.google.com/macros/s/AKfycbw5dcrIdUmwBjB0N-QvmkRmsQjuXl_dRA11OhbdrspCG7ynDakRdYZaT6JpVUy9otEJ/exec';

/**
 * Fire the form off to Google without waiting for its reply (Apps Script takes 2–4 s to answer).
 * `keepalive` lets the request finish even after we move on to the success page.
 * Google doesn't let the page read its reply (no-cors), so being offline is the only failure we can catch.
 */
function send(fields: Record<string, string>): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    fetch(SHEET_URL, { method: 'POST', mode: 'no-cors', keepalive: true, body: new URLSearchParams({ ...fields, page: location.pathname }) })
      .catch(() => {});
    return true;
  } catch {
    return false;
  }
}

/** Send one email to the sheet. `list` says which form it came from ('waitlist', 'newsletter', 'shop', …). */
export async function saveEmail(email: string, list: string): Promise<boolean> {
  if (!SHEET_URL) { console.warn('[ọjịugo] SHEET_URL is empty — email not saved:', list); return true; }
  return send({ email: email.trim(), list });
}

/** A message from the contact page — lands in the "messages" tab of the same Google Sheet. */
export async function saveMessage(m: { name: string; email: string; topic: string; message: string }): Promise<boolean> {
  if (!SHEET_URL) { console.warn('[ọjịugo] SHEET_URL is empty — message not saved'); return true; }
  return send({ kind: 'message', name: m.name.trim(), email: m.email.trim(), topic: m.topic, message: m.message.trim() });
}

/** Warm up a success page so it appears instantly. */
export function prefetch(href: string) {
  if (document.querySelector(`link[rel=prefetch][href="${href}"]`)) return;
  const l = document.createElement('link'); l.rel = 'prefetch'; l.href = href; document.head.appendChild(l);
}
