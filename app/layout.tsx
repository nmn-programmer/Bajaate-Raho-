import type { Metadata, Viewport } from 'next';
import { Toaster } from 'sonner';
import { ServiceWorkerListener } from '@/components/ServiceWorkerListener';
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
    'msapplication-TileColor': '#f97316',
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
  themeColor: '#f97316',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="bg-slate-950 text-slate-100 h-screen h-[100dvh] w-screen max-w-[100vw] overflow-hidden antialiased selection:bg-orange-500 selection:text-white" suppressHydrationWarning>
        <script
          id="theme-bootstrap-prehydrate"
          dangerouslySetInnerHTML={{ __html: INLINE_THEME_BOOTSTRAP_SCRIPT }}
        />
        <ServiceWorkerListener />
        {children}
        <Toaster richColors position="bottom-right" theme="dark" closeButton />
      </body>
    </html>
  );
}
