'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { Music } from 'lucide-react';
import { isTauri } from '@/lib/native/desktopBridge';

export interface ArtworkImageProps {
  src?: string | null;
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
 * Deterministically generates high-vibrancy aesthetic HSL gradient colors from a string
 */
function getDeterministicColors(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  const h1 = Math.abs(hash % 360);
  const h2 = (h1 + 135) % 360;
  const h3 = (h1 + 270) % 360;
  return {
    bg: `linear-gradient(135deg, hsl(${h1}, 75%, 45%) 0%, hsl(${h2}, 80%, 35%) 50%, hsl(${h3}, 85%, 22%) 100%)`,
    initials: seed.slice(0, 2).toUpperCase() || 'BR',
  };
}

/**
 * Production-Grade Artwork Image component with Next.js Image optimization,
 * true container-fill mode, native lazy loading, dynamic src change reset,
 * desktop proxy bypass, and high-fidelity procedural vinyl/gradient backup.
 */
export function ArtworkImage({
  src,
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
  const [hasError, setHasError] = useState(false);
  const [useProxyFallback, setUseProxyFallback] = useState(false);

  // Automatically reset error states whenever the image source changes
  useEffect(() => {
    setHasError(false);
    setUseProxyFallback(false);
  }, [src]);

  const procedural = useMemo(() => getDeterministicColors(alt || 'Music'), [alt]);

  // If no source or error occurred after fallback attempts, render styled procedural placeholder
  if (!src || hasError) {
    return (
      <div
        className={cn(
          'relative flex items-center justify-center overflow-hidden select-none shadow-inner',
          fill ? 'h-full w-full aspect-square' : 'rounded-lg shrink-0',
          containerClassName,
          className
        )}
        style={{
          width: fill ? undefined : (width ? `${width}px` : undefined),
          height: fill ? undefined : (height ? `${height}px` : undefined),
          background: procedural.bg,
        }}
        aria-label={alt}
      >
        {fallbackIcon || (
          <div className="flex flex-col items-center justify-center p-1 text-white/90">
            <Music className="w-1/2 h-1/2 opacity-80 drop-shadow-sm mb-0.5" aria-hidden="true" />
            <span className="text-2xs font-black tracking-widest opacity-90 drop-shadow-md">
              {procedural.initials}
            </span>
          </div>
        )}
      </div>
    );
  }

  // Handle data URLs, blob URLs, SVG data URLs, Tauri asset protocol, or direct local file URLs
  const isDirectImg =
    src.startsWith('data:') ||
    src.startsWith('blob:') ||
    src.startsWith('asset:') ||
    src.startsWith('file:') ||
    src.includes('asset.localhost') ||
    src.startsWith('/') ||
    src.includes(':\\');

  const effectiveSrc = useProxyFallback && !isDirectImg
    ? `/api/remote/image-proxy?url=${encodeURIComponent(src)}`
    : src;

  const handleImageError = () => {
    // Only attempt server proxy on web if not in Tauri/desktop and not already direct img
    if (!useProxyFallback && !isDirectImg && src.startsWith('http') && !isTauri()) {
      setUseProxyFallback(true);
    } else {
      setHasError(true);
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
          src={src}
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
        src={src}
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
