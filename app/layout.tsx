import type { Metadata, Viewport } from 'next';
import { Toaster } from 'sonner';
import { ServiceWorkerListener } from '@/components/ServiceWorkerListener';
import './globals.css';

export const metadata: Metadata = {
  title: 'Bajaate Raho! - AI Web Audio Player & Remote Library',
  description:
    'Smart Web Audio Player and AI Metadata Management System with remote drive syncing, audio fingerprinting, synced lyrics, and failover API key management.',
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
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    shortcut: ['/icon.svg'],
  },
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: 'Bajaate Raho! - AI Web Audio Player & Remote Library',
    description:
      'Smart Web Audio Player and AI Metadata Management System with remote drive syncing, audio fingerprinting, synced lyrics, and failover API key management.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Bajaate Raho! - AI Web Audio Player & Remote Library',
    description:
      'Smart Web Audio Player and AI Metadata Management System with remote drive syncing, audio fingerprinting, synced lyrics, and failover API key management.',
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
    <html lang="en" className="dark">
      <head>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any" />
        <link rel="apple-touch-icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="shortcut icon" href="/icon.svg" type="image/svg+xml" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      </head>
      <body className="bg-slate-950 text-slate-100 min-h-screen antialiased overflow-x-hidden selection:bg-orange-500 selection:text-white" suppressHydrationWarning>
        <ServiceWorkerListener />
        {children}
        <Toaster richColors position="bottom-right" theme="dark" closeButton />
      </body>
    </html>
  );
}
