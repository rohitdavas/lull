// External links shown as buttons in the app; only the ones that are set appear.

export const SUPPORT = {
  buyMeACoffee: 'https://buymeacoffee.com/rohitdavas',
  koFi: '',
  githubSponsors: '',
  stripeMonthly: '',
  stripeOneTime: '',
};

// Codes that unlock the bonus themes. Checked in the browser; case-insensitive.
export const SUPPORTER_CODES = ['LULL-THANKS'];

const KEY = 'mdreader.supporter';

export function isSupporter() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}
export function setSupporter(on) {
  try { on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch { /* ignore */ }
}
export function redeemSupporterCode(code) {
  const c = (code || '').trim().toLowerCase();
  if (c && SUPPORTER_CODES.some((x) => x.toLowerCase() === c)) { setSupporter(true); return true; }
  return false;
}

// True if any link is configured.
export function hasSupportLinks() {
  return Object.values(SUPPORT).some((v) => v && v.trim());
}
