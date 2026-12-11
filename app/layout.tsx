/*
 * Set up the root document and application providers.
 * Own metadata, global styles, theme startup, and service-worker setup.
 * Wraps the page and every other Next.js route.
 */

import type { Metadata, Viewport } from 'next';
import { ServiceWorkerListener } from '@/components/ServiceWorkerListener';
import { MotionEnvironmentProvider } from '@/lib/motion/MotionEnvironment';
import { AppToaster } from '@/components/ui/AppToaster';
import { INLINE_THEME_BOOTSTRAP_SCRIPT } from '@/lib/audio/themeStorage';
import './globals.css';

export const metadata: Metadata = {
  title: 'Bajaate Raho! - AI Web Audio Player & Remote Library',
  description:
    'Smart High-Performance Web & Desktop Audio Player with remote storage drives, real-time DSP, AI metadata tagging, synced lyrics, and offline playback.',
  applicationName: 'Bajaate Raho!',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Bajaate Raho!',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    shortcut: ['/icon-192.png'],
  },
  manifest: '/manifest.webmanifest',
  other: {
    'msapplication-TileImage': '/icon-512.png',
    'msapplication-TileColor': 'var(--accent, #f97316)',
  },
  openGraph: {
    title: 'Bajaate Raho! - AI Web Audio Player & Remote Library',
    description:
      'Smart High-Performance Web & Desktop Audio Player with remote storage drives, real-time DSP, AI metadata tagging, synced lyrics, and offline playback.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Bajaate Raho! - AI Web Audio Player & Remote Library',
    description:
      'Smart High-Performance Web & Desktop Audio Player with remote storage drives, real-time DSP, AI metadata tagging, synced lyrics, and offline playback.',
  },
};

export const viewport: Viewport = {
  themeColor: 'var(--accent, #f97316)',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Bajaate Raho!',
  operatingSystem: 'Windows, Linux, macOS, Android, iOS, Web',
  applicationCategory: 'MultimediaApplication',
  softwareVersion: '1.18.0',
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
  description:
    'Smart High-Performance Web & Desktop Audio Player with remote storage drives, real-time DSP, AI metadata tagging, synced lyrics, and offline playback.',
  featureList: [
    '10-Band Graphic Equalizer with Presets',
    'Center Vocal Phase Cancellation & Spatial Stereo Widening',
    'Chromaprint Acoustic Fingerprinting & AI Metadata Tagging',
    'Multi-Cloud Remote Storage Drives (S3, WebDAV, Google Drive)',
    'IndexedDB Offline Song Caching & Vault',
    'Time-Synced Karaoke Lyrics with Auto-Pacing',
    'Zero-Copy DMA-BUF Wayland 120Hz Hardware Compositing',
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script
          id="schema-org-jsonld"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="bg-slate-950 text-slate-100 h-screen h-[100dvh] w-screen max-w-[100vw] overflow-hidden antialiased selection:bg-orange-500 selection:text-white" suppressHydrationWarning>
        <script
          id="theme-bootstrap-prehydrate"
          dangerouslySetInnerHTML={{ __html: INLINE_THEME_BOOTSTRAP_SCRIPT }}
        />
        <ServiceWorkerListener />
        <MotionEnvironmentProvider>
          {children}
          <AppToaster />
        </MotionEnvironmentProvider>
      </body>
    </html>
  );
}
