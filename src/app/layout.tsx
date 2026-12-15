import type { Metadata, Viewport } from 'next';
import { background, pageTitle } from '@/content/letter';
import './globals.css';

export const metadata: Metadata = {
  title: pageTitle,
  description: 'A letter, typed out at the pace it was written.',
  // A letter for one person: keep it out of search engines.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // The desk colour, so the phone's status bar and overscroll match the page.
  themeColor: background.color,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The background colour from letter.config.ts, as a CSS variable every
    // stylesheet can read.
    <html lang="en" style={{ '--desk': background.color } as React.CSSProperties}>
      <head>
        {/* The letter's own typeface is on the critical path — everything else
            can arrive when it arrives. */}
        <link
          rel="preload"
          href="/fonts/TT2020StyleE-subset.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/CourierPrime-400-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      {/* The desk colour inline as well as in the stylesheet, so the first
          paint is never a white page waiting for CSS. */}
      <body style={{ background: background.color }}>{children}</body>
    </html>
  );
}
