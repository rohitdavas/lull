// Paying support config. Fill in your own handles/links — only the ones you
// set will show as buttons. All of these are external hosted checkout pages, so
// Lull stays a static, no-backend, no-account app.
//
// See MONETIZATION.md for the plan.

export const SUPPORT = {
  // One-time "coffee". e.g. 'https://www.buymeacoffee.com/yourname'
  buyMeACoffee: 'https://buymeacoffee.com/rohitdavas',
  // One-time + monthly, low fees. e.g. 'https://ko-fi.com/yourname'
  koFi: '',
  // Recurring, great for an OSS/dev audience. e.g. 'https://github.com/sponsors/yourname'
  githubSponsors: '',
  // Optional Stripe Payment Link for a monthly subscription (no code needed).
  stripeMonthly: '',
  // Optional Stripe Payment Link for a one-time amount.
  stripeOneTime: '',
};

// Codes that unlock supporter extras (bonus themes today). Honor-based and
// client-side by design — show one on your Buy Me a Coffee / Ko-fi thank-you
// message so people who pay can unlock the perks. Case-insensitive.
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

// True if any payment link is configured — used to decide whether to show the
// "Support" UI at all.
export function hasSupportLinks() {
  return Object.values(SUPPORT).some((v) => v && v.trim());
}
