const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
/** "aug 2026" — for a sighting whose day isn't remembered */
const monthYear = (d: Date) => `${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
/** "jul 12, 2026" */
export const shortDate = (d: Date, monthOnly = false) => monthOnly ? monthYear(d) : `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
/** "14 jul 2026" */
export const longDate = (d: Date, monthOnly = false) => monthOnly ? monthYear(d) : `${d.getUTCDate()} ${monthYear(d)}`;
/** "seen 8 times · first seen 7 may 2026" — on the bird's page and in its sound videos */
export const seenLine = (d: { timesSeen: number; firstSeen: Date; firstMonthOnly: boolean }) =>
  `${d.timesSeen === 1 ? 'seen once so far' : `seen ${d.timesSeen} times`} · first seen ${longDate(d.firstSeen, d.firstMonthOnly)}`;
