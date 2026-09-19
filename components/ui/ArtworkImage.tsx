'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { Music } from 'lucide-react';

export interface ArtworkImageProps {
  src?: string | null;
  alt: string;
  width?: number;
  height?: number;
  className?: string;
  containerClassName?: string;
  priority?: boolean;
  sizes?: string;
  fallbackIcon?: React.ReactNode;
}

/**
 * Optimized Artwork Image component with Next.js Image optimization,
 * native lazy loading, decoding async, and graceful fallback for local/data/broken URLs.
 */
export function ArtworkImage({
  src,
  alt,
  width = 64,
  height = 64,
  className,
  containerClassName,
  priority = false,
  sizes,
  fallbackIcon,
}: ArtworkImageProps) {
  const [hasError, setHasError] = useState(false);

  // If no source or error occurred, render styled placeholder
  if (!src || hasError) {
    return (
      <div
        className={cn(
          'flex items-center justify-center bg-slate-800 text-slate-500 rounded-lg overflow-hidden shrink-0 select-none',
          containerClassName,
          className
        )}
        style={{ width: width ? `${width}px` : undefined, height: height ? `${height}px` : undefined }}
        aria-label={alt}
      >
        {fallbackIcon || <Music className="w-1/2 h-1/2 opacity-60" aria-hidden="true" />}
      </div>
    );
  }

  // Handle data URLs, blob URLs, Tauri asset protocol, or direct local file URLs
  const isDirectImg =
    src.startsWith('data:') ||
    src.startsWith('blob:') ||
    src.startsWith('asset:') ||
    src.startsWith('file:') ||
    src.includes('asset.localhost') ||
    src.startsWith('/') ||
    src.includes(':\\');

  if (isDirectImg) {
    return (
      <img
        src={src}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        onError={() => setHasError(true)}
        className={cn('object-cover shrink-0 select-none', className)}
        style={{ width: width ? `${width}px` : undefined, height: height ? `${height}px` : undefined }}
      />
    );
  }

  // Next.js Image for remote/local static URLs
  return (
    <div
      className={cn('relative overflow-hidden shrink-0 select-none', containerClassName)}
      style={{ width: width ? `${width}px` : undefined, height: height ? `${height}px` : undefined }}
    >
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        priority={priority}
        sizes={sizes || `${width}px`}
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
        className={cn('object-cover w-full h-full', className)}
      />
    </div>
  );
}
