// Pull a single representative colour out of a book cover, so the home screen
// can tint itself to whatever you're reading. Everything is client-side (a tiny
// canvas), so it stays in keeping with Lull's no-backend, private design.

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h, s, l };
}

// Bucket pixels by hue, weight each bucket by saturation × population, and pick
// the strongest — that finds the cover's signature colour rather than the muddy
// average. Falls back to the plain average for near-greyscale covers.
export function dominantFromImageData(data) {
  const buckets = new Array(24).fill(null).map(() => ({ n: 0, w: 0, h: 0, s: 0, l: 0 }));
  let anyR = 0, anyG = 0, anyB = 0, anyN = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 125) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    anyR += r; anyG += g; anyB += b; anyN++;
    const { h, s, l } = rgbToHsl(r, g, b);
    if (l > 0.94 || l < 0.06 || s < 0.16) continue; // skip paper-white, ink-black, greys
    const bi = Math.min(23, Math.floor(h / 15));
    const w = s * (1 - Math.abs(l - 0.5)); // vivid + mid-toned counts most
    const bk = buckets[bi];
    bk.n++; bk.w += w; bk.h += h * w; bk.s += s * w; bk.l += l * w;
  }
  let best = null;
  for (const bk of buckets) if (bk.w > 0 && (!best || bk.w > best.w)) best = bk;
  if (best) return { h: best.h / best.w, s: best.s / best.w, l: best.l / best.w };
  if (anyN) return rgbToHsl(anyR / anyN, anyG / anyN, anyB / anyN); // greyscale cover
  return null;
}

// Resolve an image URL to an { h, s, l } accent, or null on any failure.
export function coverColor(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const S = 48;
        const scale = Math.min(1, S / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        resolve(dominantFromImageData(ctx.getImageData(0, 0, w, h).data));
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// Clamp a cover's { h, s, l } into a pleasant, readable accent for the current
// theme — vivid but not garish, dark enough on light themes and light enough on
// dark ones. Returns a CSS hsl() string, or null when there's no colour.
export function accentForTheme(hsl, dark) {
  if (!hsl) return null;
  const h = Math.round(hsl.h);
  const s = Math.round(Math.min(0.72, Math.max(0.34, hsl.s)) * 100);
  const l = dark
    ? Math.round(Math.min(0.74, Math.max(0.58, hsl.l)) * 100)
    : Math.round(Math.min(0.5, Math.max(0.34, hsl.l)) * 100);
  return `hsl(${h} ${s}% ${l}%)`;
}
