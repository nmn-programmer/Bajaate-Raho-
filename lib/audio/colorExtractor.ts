// Real client-side canvas pixel sampling color extractor for album artwork
export interface DynamicThemeColors {
  primary: string;
  secondary: string;
  tertiary?: string;
  glow: string;
  glowIntense: string;
  bgGradient: string;
  rgb: string;
  secondaryRgb: string;
  surface: string;
  surfaceActive: string;
  border: string;
  borderActive: string;
  scrollbarThumb: string;
  scrollbarThumbHover: string;
  scrollbarTrack: string;
  textOnAccent: string;
  isLightArtwork?: boolean;
}

const colorCache = new Map<string, DynamicThemeColors>();

export function applyThemeVariablesToDocument(colors: DynamicThemeColors) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  // Track & Accent Core Variables
  root.style.setProperty('--track-accent-color', colors.primary);
  root.style.setProperty('--track-accent-secondary', colors.secondary);
  root.style.setProperty('--track-accent-glow', colors.glow);
  root.style.setProperty('--track-accent-glow-intense', colors.glowIntense);
  root.style.setProperty('--track-accent-rgb', colors.rgb);
  root.style.setProperty('--track-secondary-rgb', colors.secondaryRgb);
  root.style.setProperty('--track-accent-surface', colors.surface);
  root.style.setProperty('--track-accent-surface-active', colors.surfaceActive);
  root.style.setProperty('--track-accent-border', colors.border);
  root.style.setProperty('--track-accent-border-active', colors.borderActive);
  root.style.setProperty('--track-accent-bg', colors.bgGradient);
  root.style.setProperty('--track-accent-text', colors.textOnAccent);

  // Adaptive Track-Based Scrollbar Palette Sync
  root.style.setProperty('--ambient-scrollbar-thumb', colors.scrollbarThumb);
  root.style.setProperty('--ambient-scrollbar-hover', colors.scrollbarThumbHover);
  root.style.setProperty('--ambient-scrollbar-track', colors.scrollbarTrack);

  // Global Adaptive Atmosphere Sync
  root.style.setProperty('--ambient-glow', colors.glow);
  root.style.setProperty('--ambient-border', colors.border);
  root.style.setProperty('--ambient-surface', colors.surface);
  root.style.setProperty('--ambient-bg-gradient', colors.bgGradient);
}

export const FIXED_THEME_PALETTES: Record<string, DynamicThemeColors> = {
  orange_flame: {
    primary: '#f97316',
    secondary: '#f43f5e',
    glow: 'rgba(249, 115, 22, 0.45)',
    glowIntense: 'rgba(249, 115, 22, 0.85)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(249, 115, 22, 0.36) 0%, rgba(244, 63, 94, 0.18) 45%, rgba(6, 9, 17, 0.96) 88%)',
    rgb: '249, 115, 22',
    secondaryRgb: '244, 63, 94',
    surface: 'rgba(249, 115, 22, 0.14)',
    surfaceActive: 'rgba(249, 115, 22, 0.28)',
    border: 'rgba(249, 115, 22, 0.32)',
    borderActive: 'rgba(249, 115, 22, 0.70)',
    scrollbarThumb: 'rgba(249, 115, 22, 0.45)',
    scrollbarThumbHover: '#f97316',
    scrollbarTrack: 'rgba(249, 115, 22, 0.05)',
    textOnAccent: '#ffffff',
  },
  cyberpunk: {
    primary: '#06b6d4',
    secondary: '#ec4899',
    glow: 'rgba(6, 182, 212, 0.45)',
    glowIntense: 'rgba(6, 182, 212, 0.85)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(6, 182, 212, 0.36) 0%, rgba(236, 72, 153, 0.18) 45%, rgba(6, 9, 17, 0.96) 88%)',
    rgb: '6, 182, 212',
    secondaryRgb: '236, 72, 153',
    surface: 'rgba(6, 182, 212, 0.14)',
    surfaceActive: 'rgba(6, 182, 212, 0.28)',
    border: 'rgba(6, 182, 212, 0.32)',
    borderActive: 'rgba(6, 182, 212, 0.70)',
    scrollbarThumb: 'rgba(6, 182, 212, 0.45)',
    scrollbarThumbHover: '#06b6d4',
    scrollbarTrack: 'rgba(6, 182, 212, 0.05)',
    textOnAccent: '#ffffff',
  },
  oled_black: {
    primary: '#f43f5e',
    secondary: '#e11d48',
    glow: 'rgba(244, 63, 94, 0.45)',
    glowIntense: 'rgba(244, 63, 94, 0.85)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(244, 63, 94, 0.28) 0%, rgba(225, 29, 72, 0.14) 45%, rgba(0, 0, 0, 0.98) 88%)',
    rgb: '244, 63, 94',
    secondaryRgb: '225, 29, 72',
    surface: 'rgba(244, 63, 94, 0.14)',
    surfaceActive: 'rgba(244, 63, 94, 0.28)',
    border: 'rgba(244, 63, 94, 0.32)',
    borderActive: 'rgba(244, 63, 94, 0.70)',
    scrollbarThumb: 'rgba(244, 63, 94, 0.45)',
    scrollbarThumbHover: '#f43f5e',
    scrollbarTrack: 'rgba(244, 63, 94, 0.05)',
    textOnAccent: '#ffffff',
  },
  sunset_gold: {
    primary: '#eab308',
    secondary: '#f97316',
    glow: 'rgba(234, 179, 8, 0.45)',
    glowIntense: 'rgba(234, 179, 8, 0.85)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(234, 179, 8, 0.36) 0%, rgba(249, 115, 22, 0.18) 45%, rgba(6, 9, 17, 0.96) 88%)',
    rgb: '234, 179, 8',
    secondaryRgb: '249, 115, 22',
    surface: 'rgba(234, 179, 8, 0.14)',
    surfaceActive: 'rgba(234, 179, 8, 0.28)',
    border: 'rgba(234, 179, 8, 0.32)',
    borderActive: 'rgba(234, 179, 8, 0.70)',
    scrollbarThumb: 'rgba(234, 179, 8, 0.45)',
    scrollbarThumbHover: '#eab308',
    scrollbarTrack: 'rgba(234, 179, 8, 0.05)',
    textOnAccent: '#080c15',
  },
  sunset_glow: {
    primary: '#eab308',
    secondary: '#f97316',
    glow: 'rgba(234, 179, 8, 0.45)',
    glowIntense: 'rgba(234, 179, 8, 0.85)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(234, 179, 8, 0.36) 0%, rgba(249, 115, 22, 0.18) 45%, rgba(6, 9, 17, 0.96) 88%)',
    rgb: '234, 179, 8',
    secondaryRgb: '249, 115, 22',
    surface: 'rgba(234, 179, 8, 0.14)',
    surfaceActive: 'rgba(234, 179, 8, 0.28)',
    border: 'rgba(234, 179, 8, 0.32)',
    borderActive: 'rgba(234, 179, 8, 0.70)',
    scrollbarThumb: 'rgba(234, 179, 8, 0.45)',
    scrollbarThumbHover: '#eab308',
    scrollbarTrack: 'rgba(234, 179, 8, 0.05)',
    textOnAccent: '#080c15',
  },
  emerald_night: {
    primary: '#10b981',
    secondary: '#06b6d4',
    glow: 'rgba(16, 185, 129, 0.45)',
    glowIntense: 'rgba(16, 185, 129, 0.85)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(16, 185, 129, 0.36) 0%, rgba(6, 182, 212, 0.18) 45%, rgba(6, 9, 17, 0.96) 88%)',
    rgb: '16, 185, 129',
    secondaryRgb: '6, 182, 212',
    surface: 'rgba(16, 185, 129, 0.14)',
    surfaceActive: 'rgba(16, 185, 129, 0.28)',
    border: 'rgba(16, 185, 129, 0.32)',
    borderActive: 'rgba(16, 185, 129, 0.70)',
    scrollbarThumb: 'rgba(16, 185, 129, 0.45)',
    scrollbarThumbHover: '#10b981',
    scrollbarTrack: 'rgba(16, 185, 129, 0.05)',
    textOnAccent: '#ffffff',
  },
};

export function getFixedThemeColors(themeName: string): DynamicThemeColors {
  return FIXED_THEME_PALETTES[themeName] || FIXED_THEME_PALETTES.orange_flame;
}

// Deterministic aesthetic vibrant palette generator when image has strict CORS or is unavailable
export function hashPalette(str: string): DynamicThemeColors {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const hue1 = Math.abs(hash % 360);
  const hue2 = (hue1 + 40 + ((hash >> 3) % 80)) % 360;

  const rgb1 = hslToRgb(hue1 / 360, 0.85, 0.55);
  const rgb2 = hslToRgb(hue2 / 360, 0.80, 0.48);

  const hex1 = rgbToHex(rgb1.r, rgb1.g, rgb1.b);
  const hex2 = rgbToHex(rgb2.r, rgb2.g, rgb2.b);

  const rgbStr = `${rgb1.r}, ${rgb1.g}, ${rgb1.b}`;
  const secRgbStr = `${rgb2.r}, ${rgb2.g}, ${rgb2.b}`;

  return {
    primary: hex1,
    secondary: hex2,
    glow: `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.45)`,
    glowIntense: `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.85)`,
    bgGradient: `radial-gradient(ellipse 80% 55% at 50% 10%, rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.38) 0%, rgba(${rgb2.r}, ${rgb2.g}, ${rgb2.b}, 0.20) 48%, rgba(6, 9, 17, 0.96) 88%)`,
    rgb: rgbStr,
    secondaryRgb: secRgbStr,
    surface: `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.14)`,
    surfaceActive: `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.28)`,
    border: `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.32)`,
    borderActive: `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.70)`,
    scrollbarThumb: `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.45)`,
    scrollbarThumbHover: hex1,
    scrollbarTrack: `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, 0.05)`,
    textOnAccent: '#ffffff',
  };
}

/**
 * Extracts true dominant and vibrant accent colors from artwork using canvas pixel quantization
 */
export async function extractArtworkColors(coverArtUrl: string): Promise<DynamicThemeColors> {
  const defaultPalette: DynamicThemeColors = {
    primary: '#f97316',
    secondary: '#f43f5e',
    glow: 'rgba(249, 115, 22, 0.45)',
    glowIntense: 'rgba(249, 115, 22, 0.85)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(249, 115, 22, 0.36) 0%, rgba(244, 63, 94, 0.18) 45%, rgba(6, 9, 17, 0.96) 88%)',
    rgb: '249, 115, 22',
    secondaryRgb: '244, 63, 94',
    surface: 'rgba(249, 115, 22, 0.14)',
    surfaceActive: 'rgba(249, 115, 22, 0.28)',
    border: 'rgba(249, 115, 22, 0.32)',
    borderActive: 'rgba(249, 115, 22, 0.70)',
    scrollbarThumb: 'rgba(249, 115, 22, 0.45)',
    scrollbarThumbHover: '#f97316',
    scrollbarTrack: 'rgba(249, 115, 22, 0.05)',
    textOnAccent: '#ffffff',
  };

  if (!coverArtUrl || typeof window === 'undefined') {
    return defaultPalette;
  }

  if (colorCache.has(coverArtUrl)) {
    return colorCache.get(coverArtUrl)!;
  }

  return new Promise<DynamicThemeColors>((resolve) => {
    const loadImage = (url: string, useCrossOrigin: boolean, callback: (img: HTMLImageElement | null) => void) => {
      const img = new Image();
      if (useCrossOrigin) {
        img.crossOrigin = 'anonymous';
      }
      const timer = setTimeout(() => {
        img.onload = null;
        img.onerror = null;
        callback(null);
      }, 3000);

      img.onload = () => {
        clearTimeout(timer);
        callback(img);
      };

      img.onerror = () => {
        clearTimeout(timer);
        callback(null);
      };

      img.src = url;
    };

    const processLoadedImage = (img: HTMLImageElement) => {
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          fallbackToHash();
          return;
        }

        const size = 64;
        canvas.width = size;
        canvas.height = size;
        ctx.drawImage(img, 0, 0, size, size);

        const imgData = ctx.getImageData(0, 0, size, size).data;
        const colorBuckets: Array<{
          r: number;
          g: number;
          b: number;
          count: number;
          sat: number;
          lum: number;
        }> = [];

        // Quantize colors into 16-level buckets
        for (let i = 0; i < imgData.length; i += 4) {
          const r = imgData[i];
          const g = imgData[i + 1];
          const b = imgData[i + 2];
          const a = imgData[i + 3];

          if (a < 100) continue; // Skip transparent background

          const hsl = rgbToHsl(r, g, b);
          const qr = Math.round(r / 16) * 16;
          const qg = Math.round(g / 16) * 16;
          const qb = Math.round(b / 16) * 16;

          let found = false;
          for (const bkt of colorBuckets) {
            if (Math.abs(bkt.r - qr) <= 24 && Math.abs(bkt.g - qg) <= 24 && Math.abs(bkt.b - qb) <= 24) {
              bkt.count++;
              found = true;
              break;
            }
          }
          if (!found) {
            colorBuckets.push({
              r: qr,
              g: qg,
              b: qb,
              count: 1,
              sat: hsl.s,
              lum: hsl.l,
            });
          }
        }

        if (colorBuckets.length === 0) {
          fallbackToHash();
          return;
        }

        // 1. Sort by raw frequency for DOMINANT color
        const frequencySorted = [...colorBuckets].sort((a, b) => b.count - a.count);
        const dominantBkt = frequencySorted[0];

        // 2. Sort by saturation-weighted vibrancy score for ACCENT color
        const vibrantSorted = [...colorBuckets].sort((a, b) => {
          // Score rewards saturation & moderate lightness over pure black/white
          const penaltyA = a.lum < 0.1 || a.lum > 0.92 ? 0.15 : 1.0;
          const penaltyB = b.lum < 0.1 || b.lum > 0.92 ? 0.15 : 1.0;
          const scoreA = a.count * Math.pow(1 + a.sat * 2.5, 2) * penaltyA;
          const scoreB = b.count * Math.pow(1 + b.sat * 2.5, 2) * penaltyB;
          return scoreB - scoreA;
        });

        // Select primary accent: prefer vibrant color if saturation > 0.2, else fallback to dominant
        let primaryBkt = vibrantSorted[0];
        if (!primaryBkt || primaryBkt.sat < 0.15) {
          primaryBkt = dominantBkt;
        }

        // Tune Primary RGB for vibrant atmosphere with a strict safe readability & contrast floor
        let primaryHsl = rgbToHsl(primaryBkt.r, primaryBkt.g, primaryBkt.b);
        if (primaryHsl.s < 0.35) primaryHsl.s = Math.min(0.85, primaryHsl.s + 0.35);
        // Guarantee atmosphere color is never too dark (min lightness 0.50) nor washed out (max 0.68)
        primaryHsl.l = Math.max(0.50, Math.min(0.68, primaryHsl.l));

        let tunedPrimary = hslToRgb(primaryHsl.h, primaryHsl.s, primaryHsl.l);

        // Calculate relative luminance and ensure safe contrast floor against dark theme (>= 0.28)
        let relLum = (0.2126 * tunedPrimary.r + 0.7152 * tunedPrimary.g + 0.0722 * tunedPrimary.b) / 255;
        if (relLum < 0.28) {
          const boostFactor = Math.min(1.6, Math.max(1.1, 0.28 / Math.max(relLum, 0.1)));
          tunedPrimary = {
            r: Math.min(255, Math.round(tunedPrimary.r * boostFactor)),
            g: Math.min(255, Math.round(tunedPrimary.g * boostFactor)),
            b: Math.min(255, Math.round(tunedPrimary.b * boostFactor)),
          };
        }

        // Select distinct secondary accent
        let secondaryBkt = vibrantSorted.find(
          (bkt) =>
            Math.abs(bkt.r - primaryBkt.r) + Math.abs(bkt.g - primaryBkt.g) + Math.abs(bkt.b - primaryBkt.b) > 70
        );

        let tunedSecondary: { r: number; g: number; b: number };
        if (secondaryBkt) {
          let secHsl = rgbToHsl(secondaryBkt.r, secondaryBkt.g, secondaryBkt.b);
          if (secHsl.s < 0.35) secHsl.s = Math.min(0.80, secHsl.s + 0.35);
          secHsl.l = Math.max(0.46, Math.min(0.64, secHsl.l));
          tunedSecondary = hslToRgb(secHsl.h, secHsl.s, secHsl.l);
        } else {
          // Analogous/Complementary offset with safe lightness floor
          const secH = (primaryHsl.h + 0.12) % 1.0;
          tunedSecondary = hslToRgb(secH, Math.min(0.85, primaryHsl.s + 0.1), Math.max(0.48, primaryHsl.l));
        }

        const hex1 = rgbToHex(tunedPrimary.r, tunedPrimary.g, tunedPrimary.b);
        const hex2 = rgbToHex(tunedSecondary.r, tunedSecondary.g, tunedSecondary.b);
        const rgbStr = `${tunedPrimary.r}, ${tunedPrimary.g}, ${tunedPrimary.b}`;
        const secRgbStr = `${tunedSecondary.r}, ${tunedSecondary.g}, ${tunedSecondary.b}`;

        const lum = (0.299 * tunedPrimary.r + 0.587 * tunedPrimary.g + 0.114 * tunedPrimary.b) / 255;
        const textOnAccent = lum > 0.62 ? '#080c15' : '#ffffff';

        const palette: DynamicThemeColors = {
          primary: hex1,
          secondary: hex2,
          glow: `rgba(${tunedPrimary.r}, ${tunedPrimary.g}, ${tunedPrimary.b}, 0.45)`,
          glowIntense: `rgba(${tunedPrimary.r}, ${tunedPrimary.g}, ${tunedPrimary.b}, 0.85)`,
          bgGradient: `radial-gradient(ellipse 80% 60% at 50% 12%, rgba(${tunedPrimary.r}, ${tunedPrimary.g}, ${tunedPrimary.b}, 0.42) 0%, rgba(${tunedSecondary.r}, ${tunedSecondary.g}, ${tunedSecondary.b}, 0.22) 48%, rgba(6, 9, 17, 0.96) 88%)`,
          rgb: rgbStr,
          secondaryRgb: secRgbStr,
          surface: `rgba(${tunedPrimary.r}, ${tunedPrimary.g}, ${tunedPrimary.b}, 0.14)`,
          surfaceActive: `rgba(${tunedPrimary.r}, ${tunedPrimary.g}, ${tunedPrimary.b}, 0.28)`,
          border: `rgba(${tunedPrimary.r}, ${tunedPrimary.g}, ${tunedPrimary.b}, 0.32)`,
          borderActive: `rgba(${tunedPrimary.r}, ${tunedPrimary.g}, ${tunedPrimary.b}, 0.70)`,
          scrollbarThumb: `rgba(${tunedPrimary.r}, ${tunedPrimary.g}, ${tunedPrimary.b}, 0.45)`,
          scrollbarThumbHover: hex1,
          scrollbarTrack: `rgba(${tunedPrimary.r}, ${tunedPrimary.g}, ${tunedPrimary.b}, 0.05)`,
          textOnAccent,
          isLightArtwork: lum > 0.65,
        };

        colorCache.set(coverArtUrl, palette);
        resolve(palette);
      } catch {
        fallbackToHash();
      }
    };

    const fallbackToHash = () => {
      const palette = hashPalette(coverArtUrl);
      colorCache.set(coverArtUrl, palette);
      resolve(palette);
    };

    // Attempt 1: Direct CORS load for data/blob URLs or CORS-enabled CDNs
    if (coverArtUrl.startsWith('data:') || coverArtUrl.startsWith('blob:')) {
      loadImage(coverArtUrl, false, (img) => {
        if (img) processLoadedImage(img);
        else fallbackToHash();
      });
    } else if (coverArtUrl.startsWith('http://') || coverArtUrl.startsWith('https://')) {
      // Direct load first
      loadImage(coverArtUrl, true, (img) => {
        if (img) {
          processLoadedImage(img);
        } else {
          // Attempt 2 via image proxy
          const proxyUrl = `/api/remote/image-proxy?url=${encodeURIComponent(coverArtUrl)}`;
          loadImage(proxyUrl, false, (proxyImg) => {
            if (proxyImg) processLoadedImage(proxyImg);
            else fallbackToHash();
          });
        }
      });
    } else {
      loadImage(coverArtUrl, false, (img) => {
        if (img) processLoadedImage(img);
        else fallbackToHash();
      });
    }
  });
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h, s, l };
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

