import { saveThemeColors } from './themeStorage';

// Real client-side canvas pixel sampling color extractor for album artwork
export interface DynamicThemeColors {
  primary: string;
  secondary: string;
  tertiary?: string;
  tertiaryRgb?: string;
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

interface RGB {
  r: number;
  g: number;
  b: number;
}

function parseHexToRgb(hex: string): RGB {
  if (!hex) return { r: 249, g: 115, b: 22 };
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    return {
      r: parseInt(clean.substring(0, 2), 16) || 249,
      g: parseInt(clean.substring(2, 4), 16) || 115,
      b: parseInt(clean.substring(4, 6), 16) || 22,
    };
  }
  return { r: 249, g: 115, b: 22 };
}

function lerpVal(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function setRawCssProperties(root: HTMLElement, colors: DynamicThemeColors) {
  root.style.setProperty('--track-accent-color', colors.primary);
  root.style.setProperty('--track-accent-secondary', colors.secondary);
  root.style.setProperty('--track-accent-tertiary', colors.tertiary || colors.secondary);
  root.style.setProperty('--track-accent-glow', colors.glow);
  root.style.setProperty('--track-accent-glow-intense', colors.glowIntense);
  root.style.setProperty('--track-accent-rgb', colors.rgb);
  root.style.setProperty('--track-secondary-rgb', colors.secondaryRgb);
  root.style.setProperty('--track-tertiary-rgb', colors.tertiaryRgb || colors.secondaryRgb);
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

let activeColorAnimId: number | null = null;
let activeCurrentRgbState: { p: RGB; s: RGB; t: RGB } | null = null;

export function applyThemeVariablesToDocument(colors: DynamicThemeColors, durationMsOverride?: number) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  // Persist colors for instant retrieval on next app restart/reload
  saveThemeColors(colors);

  // Determine user-configured transition duration
  let durationMs = 1500;
  if (typeof durationMsOverride === 'number') {
    durationMs = durationMsOverride;
  } else if (typeof window !== 'undefined') {
    try {
      const savedCustom = localStorage.getItem('bajaate_customization_settings');
      if (savedCustom) {
        const parsed = JSON.parse(savedCustom);
        const speed = parsed?.ambientTransitionSpeed;
        if (speed === 'instant') durationMs = 0;
        else if (speed === 'fast') durationMs = 600;
        else if (speed === 'gentle') durationMs = 1500;
        else if (speed === 'slow') durationMs = 2500;
        else if (speed === 'dreamy') durationMs = 4000;
      }
    } catch {}
  }

  const targetP = parseHexToRgb(colors.primary);
  const targetS = parseHexToRgb(colors.secondary);
  const targetT = parseHexToRgb(colors.tertiary || colors.secondary);

  // If first run or instant mode, apply immediately
  if (!activeCurrentRgbState || durationMs <= 50) {
    if (activeColorAnimId) cancelAnimationFrame(activeColorAnimId);
    activeCurrentRgbState = { p: targetP, s: targetS, t: targetT };
    setRawCssProperties(root, colors);
    return;
  }

  const startP = { ...activeCurrentRgbState.p };
  const startS = { ...activeCurrentRgbState.s };
  const startT = { ...activeCurrentRgbState.t };
  const startTime = performance.now();

  if (activeColorAnimId) {
    cancelAnimationFrame(activeColorAnimId);
  }

  const tick = (now: number) => {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / durationMs);
    // Smooth cosine ease-in-out
    const eased = 0.5 - 0.5 * Math.cos(progress * Math.PI);

    const curP = {
      r: lerpVal(startP.r, targetP.r, eased),
      g: lerpVal(startP.g, targetP.g, eased),
      b: lerpVal(startP.b, targetP.b, eased),
    };
    const curS = {
      r: lerpVal(startS.r, targetS.r, eased),
      g: lerpVal(startS.g, targetS.g, eased),
      b: lerpVal(startS.b, targetS.b, eased),
    };
    const curT = {
      r: lerpVal(startT.r, targetT.r, eased),
      g: lerpVal(startT.g, targetT.g, eased),
      b: lerpVal(startT.b, targetT.b, eased),
    };

    activeCurrentRgbState = { p: curP, s: curS, t: curT };

    const hexP = rgbToHex(curP.r, curP.g, curP.b);
    const hexS = rgbToHex(curS.r, curS.g, curS.b);
    const hexT = rgbToHex(curT.r, curT.g, curT.b);

    root.style.setProperty('--track-accent-color', hexP);
    root.style.setProperty('--track-accent-secondary', hexS);
    root.style.setProperty('--track-accent-tertiary', hexT);
    root.style.setProperty('--track-accent-glow', `rgba(${curP.r}, ${curP.g}, ${curP.b}, 0.45)`);
    root.style.setProperty('--track-accent-glow-intense', `rgba(${curP.r}, ${curP.g}, ${curP.b}, 0.85)`);
    root.style.setProperty('--track-accent-rgb', `${curP.r}, ${curP.g}, ${curP.b}`);
    root.style.setProperty('--track-secondary-rgb', `${curS.r}, ${curS.g}, ${curS.b}`);
    root.style.setProperty('--track-tertiary-rgb', `${curT.r}, ${curT.g}, ${curT.b}`);
    root.style.setProperty('--track-accent-surface', `rgba(${curP.r}, ${curP.g}, ${curP.b}, 0.14)`);
    root.style.setProperty('--track-accent-surface-active', `rgba(${curP.r}, ${curP.g}, ${curP.b}, 0.28)`);
    root.style.setProperty('--track-accent-border', `rgba(${curP.r}, ${curP.g}, ${curP.b}, 0.32)`);
    root.style.setProperty('--track-accent-border-active', `rgba(${curP.r}, ${curP.g}, ${curP.b}, 0.70)`);
    root.style.setProperty('--ambient-glow', `rgba(${curP.r}, ${curP.g}, ${curP.b}, 0.45)`);
    root.style.setProperty('--ambient-border', `rgba(${curP.r}, ${curP.g}, ${curP.b}, 0.32)`);
    root.style.setProperty('--ambient-surface', `rgba(${curP.r}, ${curP.g}, ${curP.b}, 0.14)`);
    root.style.setProperty('--ambient-scrollbar-thumb', `rgba(${curP.r}, ${curP.g}, ${curP.b}, 0.45)`);
    root.style.setProperty('--ambient-scrollbar-hover', hexP);

    if (progress < 1) {
      activeColorAnimId = requestAnimationFrame(tick);
    } else {
      setRawCssProperties(root, colors);
      activeColorAnimId = null;
    }
  };

  activeColorAnimId = requestAnimationFrame(tick);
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
  const hue3 = (hue1 + 180 + ((hash >> 5) % 60)) % 360;

  const rgb1 = hslToRgb(hue1 / 360, 0.85, 0.55);
  const rgb2 = hslToRgb(hue2 / 360, 0.80, 0.48);
  const rgb3 = hslToRgb(hue3 / 360, 0.75, 0.50);

  const hex1 = rgbToHex(rgb1.r, rgb1.g, rgb1.b);
  const hex2 = rgbToHex(rgb2.r, rgb2.g, rgb2.b);
  const hex3 = rgbToHex(rgb3.r, rgb3.g, rgb3.b);

  const rgbStr = `${rgb1.r}, ${rgb1.g}, ${rgb1.b}`;
  const secRgbStr = `${rgb2.r}, ${rgb2.g}, ${rgb2.b}`;
  const tertRgbStr = `${rgb3.r}, ${rgb3.g}, ${rgb3.b}`;

  return {
    primary: hex1,
    secondary: hex2,
    tertiary: hex3,
    tertiaryRgb: tertRgbStr,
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
    tertiary: '#fb923c',
    tertiaryRgb: '251, 146, 60',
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

        // Select distinct tertiary harmonic accent
        let tertiaryBkt = vibrantSorted.find(
          (bkt) =>
            Math.abs(bkt.r - primaryBkt.r) + Math.abs(bkt.g - primaryBkt.g) + Math.abs(bkt.b - primaryBkt.b) > 75 &&
            (!secondaryBkt || Math.abs(bkt.r - secondaryBkt.r) + Math.abs(bkt.g - secondaryBkt.g) + Math.abs(bkt.b - secondaryBkt.b) > 60)
        );

        let tunedTertiary: { r: number; g: number; b: number };
        if (tertiaryBkt) {
          let tertHsl = rgbToHsl(tertiaryBkt.r, tertiaryBkt.g, tertiaryBkt.b);
          if (tertHsl.s < 0.35) tertHsl.s = Math.min(0.85, tertHsl.s + 0.3);
          tertHsl.l = Math.max(0.44, Math.min(0.62, tertHsl.l));
          tunedTertiary = hslToRgb(tertHsl.h, tertHsl.s, tertHsl.l);
        } else {
          // Triadic harmonic offset
          const tertH = (primaryHsl.h + 0.33) % 1.0;
          tunedTertiary = hslToRgb(tertH, Math.min(0.85, primaryHsl.s), Math.max(0.48, primaryHsl.l));
        }

        const hex3 = rgbToHex(tunedTertiary.r, tunedTertiary.g, tunedTertiary.b);
        const tertRgbStr = `${tunedTertiary.r}, ${tunedTertiary.g}, ${tunedTertiary.b}`;

        const lum = (0.299 * tunedPrimary.r + 0.587 * tunedPrimary.g + 0.114 * tunedPrimary.b) / 255;
        const textOnAccent = lum > 0.62 ? '#080c15' : '#ffffff';

        const palette: DynamicThemeColors = {
          primary: hex1,
          secondary: hex2,
          tertiary: hex3,
          tertiaryRgb: tertRgbStr,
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

