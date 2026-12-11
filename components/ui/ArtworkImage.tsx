'use client';

/*
 * Render the Artwork Image interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/CoverMosaic.tsx`, `components/ui/UniversalContextMenu.tsx`; imports `lib/utils.ts`, `lib/native/desktopBridge.ts`.
 */

import React, { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { Music } from 'lucide-react';
import { isTauri } from '@/lib/native/desktopBridge';
import { useCoverUrl } from '@/lib/audio/covers';
import { safeEncodeURIComponent } from '@/lib/utils/safeUri';
import { fetchImageAsDataUrlClient } from '@/lib/remote/youtubeClient';

export interface ArtworkImageProps {
  src?: string | null;
  coverKey?: string | null;
  alt: string;
  width?: number;
  height?: number;
  fill?: boolean;
  className?: string;
  containerClassName?: string;
  priority?: boolean;
  sizes?: string;
  fallbackIcon?: React.ReactNode;
  draggable?: boolean;
}

/**
 * Deterministically generates soft pastel aesthetic HSL gradient colors from a string.
 * Uses soft, calm pastel tones with high-contrast minimalist accents.
 */
function getDeterministicPastelColors(seed: string) {
  let hash = 0;
  const cleanSeed = (seed || 'Music').trim();
  for (let i = 0; i < cleanSeed.length; i++) {
    hash = cleanSeed.charCodeAt(i) + ((hash << 5) - hash);
  }
  const h1 = Math.abs(hash % 360);
  const h2 = (h1 + 40) % 360;
  // Soft pastel range: 50-65% saturation, 70-78% lightness
  const c1 = `hsl(${h1}, 55%, 72%)`;
  const c2 = `hsl(${h2}, 60%, 65%)`;
  const textColor = `hsl(${h1}, 50%, 20%)`;

  const cleanLetters = cleanSeed.replace(/[^a-zA-Z0-9]/g, '');
  const initials = cleanLetters.length >= 2 ? cleanLetters.slice(0, 2).toUpperCase() : cleanSeed.slice(0, 2).toUpperCase() || '♪';

  return {
    bg: `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`,
    textColor,
    initials,
  };
}

/**
 * Production-Grade Artwork Image component with Next.js Image optimization,
 * container-fill mode, resilient error fallbacks, and soft pastel gradient cards
 * with minimalist music note icons for songs without embedded art.
 */
export function ArtworkImage({
  src,
  coverKey,
  alt,
  width,
  height,
  fill = false,
  className,
  containerClassName,
  priority = false,
  sizes,
  fallbackIcon,
  draggable = false,
}: ArtworkImageProps) {
  const [errorSrc, setErrorSrc] = useState<string | null>(null);
  const [proxyFallbackSrc, setProxyFallbackSrc] = useState<string | null>(null);

  // Determine requested thumbnail size: sm for <= 160px or non-fill small, lg for large display
  const targetDim = Math.max(width || 0, height || 0);
  const requestedSize = (fill && !width) || targetDim > 160 ? 'lg' : 'sm';

  const { url: resolvedCoverUrl } = useCoverUrl(
    coverKey ? { coverKey, coverArt: src || undefined } : null,
    requestedSize
  );

  const rawActive = coverKey && resolvedCoverUrl ? resolvedCoverUrl : src;
  const activeSrc = rawActive && typeof rawActive === 'string' && rawActive.trim() !== '' && rawActive !== 'null' && rawActive !== 'undefined'
    ? rawActive.trim()
    : null;
  const hasError = Boolean(activeSrc && errorSrc === activeSrc);
  const useProxyFallback = Boolean(activeSrc && proxyFallbackSrc === activeSrc);
  const isTauriDesktop = isTauri();
  const isDirectImg = Boolean(activeSrc && (
    activeSrc.startsWith('data:') ||
    activeSrc.startsWith('blob:') ||
    activeSrc.startsWith('asset:') ||
    activeSrc.startsWith('file:') ||
    activeSrc.includes('asset.localhost') ||
    activeSrc.startsWith('/') ||
    activeSrc.includes(':\\')
  ));
  const [nativeProxyEntry, setNativeProxyEntry] = useState<{ src: string; dataUrl: string } | null>(null);
  const nativeProxySrc =
    activeSrc && nativeProxyEntry?.src === activeSrc ? nativeProxyEntry.dataUrl : null;

  useEffect(() => {
    if (!isTauriDesktop || !useProxyFallback || isDirectImg || !activeSrc?.startsWith('http')) return;
    let isCurrent = true;
    void fetchImageAsDataUrlClient(activeSrc).then((dataUrl) => {
      if (!isCurrent) return;
      if (dataUrl) setNativeProxyEntry({ src: activeSrc, dataUrl });
      else setErrorSrc(activeSrc);
    });
    return () => {
      isCurrent = false;
    };
  }, [activeSrc, isDirectImg, isTauriDesktop, useProxyFallback]);

  const pastel = useMemo(() => getDeterministicPastelColors(alt || 'Music'), [alt]);

  // If no source or error occurred, render approved soft pastel gradient card with minimalist music note icon
  if (!activeSrc || hasError) {
    const isTiny = (width && width <= 48) || (height && height <= 48);

    return (
      <div
        className={cn(
          'relative flex flex-col items-center justify-center overflow-hidden select-none transition-colors',
          fill ? 'h-full w-full aspect-square' : 'rounded-lg shrink-0',
          containerClassName,
          className
        )}
        style={{
          width: fill ? undefined : (width ? `${width}px` : undefined),
          height: fill ? undefined : (height ? `${height}px` : undefined),
          background: pastel.bg,
        }}
        aria-label={alt}
      >
        {fallbackIcon || (
          <div className="flex flex-col items-center justify-center text-center p-1 pointer-events-none select-none">
            <div
              className="flex items-center justify-center rounded-full p-1.5 transition-transform"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.55)',
                color: pastel.textColor,
              }}
            >
              <Music className={cn(isTiny ? 'w-3.5 h-3.5' : 'w-5 h-5', 'stroke-[2.2]')} aria-hidden="true" />
            </div>
            {!isTiny && (
              <span
                className="mt-1 text-[11px] font-bold tracking-wider leading-none opacity-90"
                style={{ color: pastel.textColor }}
              >
                {pastel.initials}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  const effectiveSrc = useProxyFallback && !isDirectImg
    ? isTauriDesktop
      ? nativeProxySrc || activeSrc
      : `/api/remote/image-proxy?url=${safeEncodeURIComponent(activeSrc)}`
    : activeSrc;

  const handleImageError = () => {
    if (!useProxyFallback && !isDirectImg && activeSrc.startsWith('http')) {
      setProxyFallbackSrc(activeSrc);
    } else if (isTauriDesktop && useProxyFallback && !nativeProxySrc) {
      // Wait for the native image proxy result before showing the fallback card.
    } else {
      setErrorSrc(activeSrc);
    }
  };

  // 1. Container Fill Mode (CV-01 fix): absolute stretch to parent container without shrink/inline width constraints
  if (fill) {
    if (isDirectImg || useProxyFallback) {
      return (
        <div className={cn('relative block h-full w-full overflow-hidden select-none', containerClassName)}>
          <img
            src={effectiveSrc}
            alt={alt}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            draggable={draggable}
            referrerPolicy="no-referrer"
            onError={handleImageError}
            className={cn('absolute inset-0 h-full w-full object-cover select-none', className)}
          />
        </div>
      );
    }

    return (
      <div className={cn('relative block h-full w-full overflow-hidden select-none', containerClassName)}>
        <Image
          src={activeSrc}
          alt={alt}
          fill
          priority={priority}
          sizes={sizes || '100vw'}
          draggable={draggable}
          referrerPolicy="no-referrer"
          onError={handleImageError}
          className={cn('absolute inset-0 h-full w-full object-cover', className)}
        />
      </div>
    );
  }

  // 2. Fixed/Explicit Size Mode
  const defaultDim = 64;
  const targetW = width || defaultDim;
  const targetH = height || defaultDim;

  if (isDirectImg || useProxyFallback) {
    return (
      <div
        className={cn('relative overflow-hidden shrink-0 select-none', containerClassName)}
        style={{ width: `${targetW}px`, height: `${targetH}px` }}
      >
        <img
          src={effectiveSrc}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          draggable={draggable}
          referrerPolicy="no-referrer"
          onError={handleImageError}
          className={cn('object-cover w-full h-full shrink-0 select-none', className)}
        />
      </div>
    );
  }

  // Next.js Image for remote/local static URLs
  return (
    <div
      className={cn('relative overflow-hidden shrink-0 select-none', containerClassName)}
      style={{ width: `${targetW}px`, height: `${targetH}px` }}
    >
      <Image
        src={activeSrc}
        alt={alt}
        width={targetW}
        height={targetH}
        priority={priority}
        sizes={sizes || `${targetW}px`}
        draggable={draggable}
        referrerPolicy="no-referrer"
        onError={handleImageError}
        className={cn('object-cover w-full h-full', className)}
      />
    </div>
  );
}
