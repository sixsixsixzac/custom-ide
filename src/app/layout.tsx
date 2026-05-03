import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Custom IDE',
  description: 'AI-powered desktop IDE built with Electron + Next.js',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
