const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
/** "aug 2026" — for a sighting whose day isn't remembered */
const monthYear = (d: Date) => `${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
/** "jul 12, 2026" */
export const shortDate = (d: Date, monthOnly = false) => monthOnly ? monthYear(d) : `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
/** "14 jul 2026" */
export const longDate = (d: Date, monthOnly = false) => monthOnly ? monthYear(d) : `${d.getUTCDate()} ${monthYear(d)}`;
