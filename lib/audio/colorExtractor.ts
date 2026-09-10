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

// Helper to enforce strict minimum brightness limits; if too dark, apply light theme variant colors
function enforceBrightnessLimit(r: number, g: number, b: number, minLum: number = 70): { r: number; g: number; b: number; isLight: boolean } {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum < minLum) {
    // Exceeds darkness limit -> apply corresponding bright/light theme color boost
    const factor = Math.min(2.8, minLum / Math.max(lum, 10));
    return {
      r: Math.min(255, Math.round(r * factor)),
      g: Math.min(255, Math.round(g * factor)),
      b: Math.min(255, Math.round(b * factor)),
      isLight: true,
    };
  }
  return { r, g, b, isLight: lum > 180 };
}

export const FIXED_THEME_PALETTES: Record<string, DynamicThemeColors> = {
  orange_flame: {
    primary: '#fb923c',
    secondary: '#fb7185',
    glow: 'rgba(251, 146, 60, 0.50)',
    glowIntense: 'rgba(251, 146, 60, 0.90)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(251, 146, 60, 0.40) 0%, rgba(251, 113, 133, 0.22) 45%, rgba(10, 14, 26, 0.96) 88%)',
    rgb: '251, 146, 60',
    secondaryRgb: '251, 113, 133',
    surface: 'rgba(251, 146, 60, 0.18)',
    surfaceActive: 'rgba(251, 146, 60, 0.32)',
    border: 'rgba(251, 146, 60, 0.40)',
    borderActive: 'rgba(251, 146, 60, 0.80)',
    scrollbarThumb: 'rgba(251, 146, 60, 0.50)',
    scrollbarThumbHover: '#fb923c',
    scrollbarTrack: 'rgba(251, 146, 60, 0.08)',
    textOnAccent: '#080c15',
  },
  cyberpunk: {
    primary: '#22d3ee',
    secondary: '#f472b6',
    glow: 'rgba(34, 211, 238, 0.50)',
    glowIntense: 'rgba(34, 211, 238, 0.90)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(34, 211, 238, 0.40) 0%, rgba(244, 114, 182, 0.22) 45%, rgba(10, 14, 26, 0.96) 88%)',
    rgb: '34, 211, 238',
    secondaryRgb: '244, 114, 182',
    surface: 'rgba(34, 211, 238, 0.18)',
    surfaceActive: 'rgba(34, 211, 238, 0.32)',
    border: 'rgba(34, 211, 238, 0.40)',
    borderActive: 'rgba(34, 211, 238, 0.80)',
    scrollbarThumb: 'rgba(34, 211, 238, 0.50)',
    scrollbarThumbHover: '#22d3ee',
    scrollbarTrack: 'rgba(34, 211, 238, 0.08)',
    textOnAccent: '#080c15',
  },
  oled_black: {
    primary: '#fb7185',
    secondary: '#f43f5e',
    glow: 'rgba(251, 113, 133, 0.50)',
    glowIntense: 'rgba(251, 113, 133, 0.90)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(251, 113, 133, 0.32) 0%, rgba(244, 63, 94, 0.18) 45%, rgba(0, 0, 0, 0.98) 88%)',
    rgb: '251, 113, 133',
    secondaryRgb: '244, 63, 94',
    surface: 'rgba(251, 113, 133, 0.18)',
    surfaceActive: 'rgba(251, 113, 133, 0.32)',
    border: 'rgba(251, 113, 133, 0.40)',
    borderActive: 'rgba(251, 113, 133, 0.80)',
    scrollbarThumb: 'rgba(251, 113, 133, 0.50)',
    scrollbarThumbHover: '#fb7185',
    scrollbarTrack: 'rgba(251, 113, 133, 0.08)',
    textOnAccent: '#080c15',
  },
  sunset_gold: {
    primary: '#facc15',
    secondary: '#fb923c',
    glow: 'rgba(250, 204, 21, 0.50)',
    glowIntense: 'rgba(250, 204, 21, 0.90)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(250, 204, 21, 0.40) 0%, rgba(251, 146, 60, 0.22) 45%, rgba(10, 14, 26, 0.96) 88%)',
    rgb: '250, 204, 21',
    secondaryRgb: '251, 146, 60',
    surface: 'rgba(250, 204, 21, 0.18)',
    surfaceActive: 'rgba(250, 204, 21, 0.32)',
    border: 'rgba(250, 204, 21, 0.40)',
    borderActive: 'rgba(250, 204, 21, 0.80)',
    scrollbarThumb: 'rgba(250, 204, 21, 0.50)',
    scrollbarThumbHover: '#facc15',
    scrollbarTrack: 'rgba(250, 204, 21, 0.08)',
    textOnAccent: '#080c15',
  },
  sunset_glow: {
    primary: '#facc15',
    secondary: '#fb923c',
    glow: 'rgba(250, 204, 21, 0.50)',
    glowIntense: 'rgba(250, 204, 21, 0.90)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(250, 204, 21, 0.40) 0%, rgba(251, 146, 60, 0.22) 45%, rgba(10, 14, 26, 0.96) 88%)',
    rgb: '250, 204, 21',
    secondaryRgb: '251, 146, 60',
    surface: 'rgba(250, 204, 21, 0.18)',
    surfaceActive: 'rgba(250, 204, 21, 0.32)',
    border: 'rgba(250, 204, 21, 0.40)',
    borderActive: 'rgba(250, 204, 21, 0.80)',
    scrollbarThumb: 'rgba(250, 204, 21, 0.50)',
    scrollbarThumbHover: '#facc15',
    scrollbarTrack: 'rgba(250, 204, 21, 0.08)',
    textOnAccent: '#080c15',
  },
  emerald_night: {
    primary: '#34d399',
    secondary: '#22d3ee',
    glow: 'rgba(52, 211, 153, 0.50)',
    glowIntense: 'rgba(52, 211, 153, 0.90)',
    bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(52, 211, 153, 0.40) 0%, rgba(34, 211, 238, 0.22) 45%, rgba(10, 14, 26, 0.96) 88%)',
    rgb: '52, 211, 153',
    secondaryRgb: '34, 211, 238',
    surface: 'rgba(52, 211, 153, 0.18)',
    surfaceActive: 'rgba(52, 211, 153, 0.32)',
    border: 'rgba(52, 211, 153, 0.40)',
    borderActive: 'rgba(52, 211, 153, 0.80)',
    scrollbarThumb: 'rgba(52, 211, 153, 0.50)',
    scrollbarThumbHover: '#34d399',
    scrollbarTrack: 'rgba(52, 211, 153, 0.08)',
    textOnAccent: '#080c15',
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

  const rgb1 = hslToRgb(hue1 / 360, 0.90, 0.62);
  const rgb2 = hslToRgb(hue2 / 360, 0.85, 0.58);

  // Enforce strict minimum brightness limits
  const checked1 = enforceBrightnessLimit(rgb1.r, rgb1.g, rgb1.b, 75);
  const checked2 = enforceBrightnessLimit(rgb2.r, rgb2.g, rgb2.b, 75);

  const hex1 = rgbToHex(checked1.r, checked1.g, checked1.b);
  const hex2 = rgbToHex(checked2.r, checked2.g, checked2.b);

  const rgbStr = `${checked1.r}, ${checked1.g}, ${checked1.b}`;
  const secRgbStr = `${checked2.r}, ${checked2.g}, ${checked2.b}`;

  return {
    primary: hex1,
    secondary: hex2,
    glow: `rgba(${checked1.r}, ${checked1.g}, ${checked1.b}, 0.50)`,
    glowIntense: `rgba(${checked1.r}, ${checked1.g}, ${checked1.b}, 0.90)`,
    bgGradient: `radial-gradient(ellipse 80% 55% at 50% 10%, rgba(${checked1.r}, ${checked1.g}, ${checked1.b}, 0.42) 0%, rgba(${checked2.r}, ${checked2.g}, ${checked2.b}, 0.24) 48%, rgba(10, 14, 26, 0.96) 88%)`,
    rgb: rgbStr,
    secondaryRgb: secRgbStr,
    surface: `rgba(${checked1.r}, ${checked1.g}, ${checked1.b}, 0.18)`,
    surfaceActive: `rgba(${checked1.r}, ${checked1.g}, ${checked1.b}, 0.32)`,
    border: `rgba(${checked1.r}, ${checked1.g}, ${checked1.b}, 0.40)`,
    borderActive: `rgba(${checked1.r}, ${checked1.g}, ${checked1.b}, 0.80)`,
    scrollbarThumb: `rgba(${checked1.r}, ${checked1.g}, ${checked1.b}, 0.50)`,
    scrollbarThumbHover: hex1,
    scrollbarTrack: `rgba(${checked1.r}, ${checked1.g}, ${checked1.b}, 0.08)`,
    textOnAccent: '#080c15',
  };
}

/**
 * Extracts true dominant and vibrant accent colors from artwork using canvas pixel quantization with strict brightness enforcement
 */
export async function extractArtworkColors(coverArtUrl: string): Promise<DynamicThemeColors> {
  const defaultPalette: DynamicThemeColors = FIXED_THEME_PALETTES.orange_flame;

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

        for (let i = 0; i < imgData.length; i += 4) {
          const r = imgData[i];
          const g = imgData[i + 1];
          const b = imgData[i + 2];
          const a = imgData[i + 3];

          if (a < 100) continue;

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

        const frequencySorted = [...colorBuckets].sort((a, b) => b.count - a.count);
        const dominantBkt = frequencySorted[0];

        const vibrantSorted = [...colorBuckets].sort((a, b) => {
          const penaltyA = a.lum < 0.12 || a.lum > 0.92 ? 0.15 : 1.0;
          const penaltyB = b.lum < 0.12 || b.lum > 0.92 ? 0.15 : 1.0;
          const scoreA = a.count * Math.pow(1 + a.sat * 2.5, 2) * penaltyA;
          const scoreB = b.count * Math.pow(1 + b.sat * 2.5, 2) * penaltyB;
          return scoreB - scoreA;
        });

        let primaryBkt = vibrantSorted[0];
        if (!primaryBkt || primaryBkt.sat < 0.15) {
          primaryBkt = dominantBkt;
        }

        // Apply strict minimum brightness limits (min lightness 0.58, min luminance 75)
        let primaryHsl = rgbToHsl(primaryBkt.r, primaryBkt.g, primaryBkt.b);
        if (primaryHsl.s < 0.35) primaryHsl.s = Math.min(0.90, primaryHsl.s + 0.35);
        primaryHsl.l = Math.max(0.58, Math.min(0.78, Math.max(primaryHsl.l, 0.58)));

        let tunedPrimary = hslToRgb(primaryHsl.h, primaryHsl.s, primaryHsl.l);
        let checkedPrimary = enforceBrightnessLimit(tunedPrimary.r, tunedPrimary.g, tunedPrimary.b, 75);

        let secondaryBkt = vibrantSorted.find(
          (bkt) =>
            Math.abs(bkt.r - primaryBkt.r) + Math.abs(bkt.g - primaryBkt.g) + Math.abs(bkt.b - primaryBkt.b) > 70
        );

        let tunedSecondary: { r: number; g: number; b: number };
        if (secondaryBkt) {
          let secHsl = rgbToHsl(secondaryBkt.r, secondaryBkt.g, secondaryBkt.b);
          if (secHsl.s < 0.35) secHsl.s = Math.min(0.85, secHsl.s + 0.35);
          secHsl.l = Math.max(0.54, Math.min(0.72, Math.max(secHsl.l, 0.54)));
          tunedSecondary = hslToRgb(secHsl.h, secHsl.s, secHsl.l);
        } else {
          const secH = (primaryHsl.h + 0.14) % 1.0;
          tunedSecondary = hslToRgb(secH, Math.min(0.90, primaryHsl.s + 0.1), Math.max(0.58, primaryHsl.l));
        }

        let checkedSecondary = enforceBrightnessLimit(tunedSecondary.r, tunedSecondary.g, tunedSecondary.b, 70);

        const hex1 = rgbToHex(checkedPrimary.r, checkedPrimary.g, checkedPrimary.b);
        const hex2 = rgbToHex(checkedSecondary.r, checkedSecondary.g, checkedSecondary.b);
        const rgbStr = `${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}`;
        const secRgbStr = `${checkedSecondary.r}, ${checkedSecondary.g}, ${checkedSecondary.b}`;

        const lum = (0.299 * checkedPrimary.r + 0.587 * checkedPrimary.g + 0.114 * checkedPrimary.b) / 255;
        const textOnAccent = lum > 0.60 ? '#080c15' : '#ffffff';

        // If overall extracted artwork is exceptionally dark, automatically apply corresponding light/luminous theme variant colors
        const isExtremelyDark = checkedPrimary.isLight || lum < 0.25;

        const palette: DynamicThemeColors = {
          primary: hex1,
          secondary: hex2,
          glow: `rgba(${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}, 0.50)`,
          glowIntense: `rgba(${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}, 0.90)`,
          bgGradient: isExtremelyDark
            ? `radial-gradient(ellipse 80% 60% at 50% 12%, rgba(${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}, 0.45) 0%, rgba(${checkedSecondary.r}, ${checkedSecondary.g}, ${checkedSecondary.b}, 0.25) 48%, rgba(20, 24, 38, 0.98) 88%)`
            : `radial-gradient(ellipse 80% 60% at 50% 12%, rgba(${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}, 0.42) 0%, rgba(${checkedSecondary.r}, ${checkedSecondary.g}, ${checkedSecondary.b}, 0.22) 48%, rgba(10, 14, 26, 0.96) 88%)`,
          rgb: rgbStr,
          secondaryRgb: secRgbStr,
          surface: `rgba(${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}, 0.18)`,
          surfaceActive: `rgba(${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}, 0.32)`,
          border: `rgba(${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}, 0.40)`,
          borderActive: `rgba(${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}, 0.80)`,
          scrollbarThumb: `rgba(${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}, 0.50)`,
          scrollbarThumbHover: hex1,
          scrollbarTrack: `rgba(${checkedPrimary.r}, ${checkedPrimary.g}, ${checkedPrimary.b}, 0.08)`,
          textOnAccent,
          isLightArtwork: isExtremelyDark || lum > 0.65,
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

    if (coverArtUrl.startsWith('data:') || coverArtUrl.startsWith('blob:')) {
      loadImage(coverArtUrl, false, (img) => {
        if (img) processLoadedImage(img);
        else fallbackToHash();
      });
    } else if (coverArtUrl.startsWith('http://') || coverArtUrl.startsWith('https://')) {
      loadImage(coverArtUrl, true, (img) => {
        if (img) {
          processLoadedImage(img);
        } else {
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


