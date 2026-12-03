/**
 * ọjịugo — website forms into this Google Sheet.
 *   • sign-ups (waitlist / letters) → "signups" tab:  when · email · list · page
 *   • contact-page messages          → "messages" tab: when · name · email · topic · message · page
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const p = (e && e.parameter) || {};
    return p.kind === 'message' ? saveMessage(p) : saveSignup(p);
  } finally {
    lock.releaseLock();
  }
}

function saveSignup(p) {
  const sh = tab('signups', ['when', 'email', 'list', 'page']);
  const email = String(p.email || '').trim().toLowerCase().slice(0, 254);
  if (!isEmail(email)) return reply({ ok: false, reason: 'bad email' });
  const list = clean(p.list || 'waitlist').slice(0, 40);
  const n = sh.getLastRow() - 1;
  if (n > 0) {
    const rows = sh.getRange(2, 2, n, 2).getValues();
    if (rows.some(function (r) { return String(r[0]).replace(/^'/, '') === email && r[1] === list; })) return reply({ ok: true, already: true });
  }
  sh.appendRow([new Date(), clean(email), list, clean(p.page || '').slice(0, 200)]);
  return reply({ ok: true });
}

function saveMessage(p) {
  const sh = tab('messages', ['when', 'name', 'email', 'topic', 'message', 'page']);
  const email = String(p.email || '').trim().toLowerCase().slice(0, 254);
  const message = String(p.message || '').trim().slice(0, 4000);
  if (!isEmail(email) || !message) return reply({ ok: false, reason: 'missing email or message' });
  sh.appendRow([new Date(), clean(String(p.name || '').slice(0, 120)), clean(email), clean(String(p.topic || '').slice(0, 60)), clean(message), clean(String(p.page || '').slice(0, 200))]);
  return reply({ ok: true });
}

function tab(name, headings) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) sh.appendRow(headings);
  return sh;
}
function isEmail(s) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s); }
// stop anything that looks like a spreadsheet formula from running
function clean(s) { s = String(s); return /^[=+\-@]/.test(s) ? "'" + s : s; }
function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
