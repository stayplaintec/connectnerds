import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const display = localFont({ src: '../../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2', variable: '--font-display', display: 'swap', weight: '200 800' });
const sans = localFont({ src: '../../node_modules/@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2', variable: '--font-sans', display: 'swap', weight: '100 900' });

export const metadata: Metadata = {
  title: { default: 'ConnectNerds', template: '%s | ConnectNerds' },
  description: 'Connecting African talent with global opportunities. Fixed-price work, paid in USD.'
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
