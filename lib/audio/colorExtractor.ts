// Real client-side canvas pixel sampling color extractor for album artwork
export interface DynamicThemeColors {
  primary: string;
  secondary: string;
  glow: string;
  bgGradient: string;
}

const colorCache = new Map<string, DynamicThemeColors>();

// Deterministic aesthetic palette generator when image has strict CORS or is unavailable
export function hashPalette(str: string): DynamicThemeColors {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const hue1 = Math.abs(hash % 360);
  const hue2 = (hue1 + 45 + ((hash >> 3) % 60)) % 360;

  const rgb1 = hslToRgb(hue1 / 360, 0.85, 0.52);
  const rgb2 = hslToRgb(hue2 / 360, 0.80, 0.48);

  const hex1 = rgbToHex(rgb1.r, rgb1.g, rgb1.b);
  const hex2 = rgbToHex(rgb2.r, rgb2.g, rgb2.b);

  return {
    primary: hex1,
    secondary: hex2,
    glow: `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.35)`,
    bgGradient: `radial-gradient(circle at 50% 25%, rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.28) 0%, #080c14 85%)`,
  };
}

/**
 * Extracts dominant vibrant colors from an image URL using canvas pixel sampling
 */
export async function extractArtworkColors(coverArtUrl: string): Promise<DynamicThemeColors> {
  if (!coverArtUrl || typeof window === 'undefined') {
    return {
      primary: '#f97316',
      secondary: '#ef4444',
      glow: 'rgba(249, 115, 22, 0.4)',
      bgGradient: 'radial-gradient(circle at 50% 20%, rgba(249, 115, 22, 0.25) 0%, #080c14 85%)',
    };
  }

  if (colorCache.has(coverArtUrl)) {
    return colorCache.get(coverArtUrl)!;
  }

  return new Promise<DynamicThemeColors>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const fallback = () => {
      const palette = hashPalette(coverArtUrl);
      colorCache.set(coverArtUrl, palette);
      resolve(palette);
    };

    const timer = setTimeout(fallback, 1500); // 1.5s timeout safety

    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          fallback();
          return;
        }

        const size = 36;
        canvas.width = size;
        canvas.height = size;
        ctx.drawImage(img, 0, 0, size, size);

        const imgData = ctx.getImageData(0, 0, size, size).data;
        const colorBuckets: Array<{ r: number; g: number; b: number; count: number; sat: number }> = [];

        // Sample pixels, grouping similar colors
        for (let i = 0; i < imgData.length; i += 4) {
          const r = imgData[i];
          const g = imgData[i + 1];
          const b = imgData[i + 2];
          const a = imgData[i + 3];

          if (a < 128) continue; // Ignore transparent pixels

          // Calculate perceived brightness and saturation
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const brightness = (r * 299 + g * 587 + b * 114) / 1000;
          const sat = max === 0 ? 0 : (max - min) / max;

          // Exclude extreme near-blacks, near-whites, and low-saturation washed grays
          if (brightness < 25 || brightness > 235 || sat < 0.2) continue;

          // Find or create bucket (quantize to 32 steps)
          const qr = Math.round(r / 32) * 32;
          const qg = Math.round(g / 32) * 32;
          const qb = Math.round(b / 32) * 32;

          let found = false;
          for (const bkt of colorBuckets) {
            if (Math.abs(bkt.r - qr) < 28 && Math.abs(bkt.g - qg) < 28 && Math.abs(bkt.b - qb) < 28) {
              bkt.count++;
              found = true;
              break;
            }
          }
          if (!found) {
            colorBuckets.push({ r: qr, g: qg, b: qb, count: 1, sat });
          }
        }

        if (colorBuckets.length === 0) {
          fallback();
          return;
        }

        // Sort by saturation-weighted frequency
        colorBuckets.sort((a, b) => b.count * (1 + b.sat * 2) - a.count * (1 + a.sat * 2));

        const primaryRgb = colorBuckets[0];
        const secondaryRgb = colorBuckets.length > 1 ? colorBuckets[1] : {
          r: Math.min(255, primaryRgb.r + 40),
          g: Math.max(0, primaryRgb.g - 30),
          b: Math.min(255, primaryRgb.b + 50),
        };

        const hex1 = rgbToHex(primaryRgb.r, primaryRgb.g, primaryRgb.b);
        const hex2 = rgbToHex(secondaryRgb.r, secondaryRgb.g, secondaryRgb.b);

        const palette: DynamicThemeColors = {
          primary: hex1,
          secondary: hex2,
          glow: `rgba(${primaryRgb.r}, ${primaryRgb.g}, ${primaryRgb.b}, 0.4)`,
          bgGradient: `radial-gradient(circle at 50% 25%, rgba(${primaryRgb.r}, ${primaryRgb.g}, ${primaryRgb.b}, 0.32) 0%, #080c14 85%)`,
        };

        colorCache.set(coverArtUrl, palette);
        resolve(palette);
      } catch (err) {
        // Tainted canvas on remote images without Access-Control-Allow-Origin
        fallback();
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      fallback();
    };

    img.src = coverArtUrl;
  });
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  let r: number, g: number, b: number;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
}
