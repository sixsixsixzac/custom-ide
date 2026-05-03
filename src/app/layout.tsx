import type { Metadata } from 'next';
import './globals.css';

console.log('🏗️ [NEXT.JS] Layout component initializing...');

export const metadata: Metadata = {
  title: 'Custom IDE',
  description: 'AI-powered desktop IDE built with Electron + Next.js',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  console.log('📄 [NEXT.JS] Root layout rendering...');
  
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
