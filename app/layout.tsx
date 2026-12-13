import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'ShortForge AI',
  description: 'Create narrated vertical shorts',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          background: '#0b1020',
          color: '#f3f4f6',
          fontFamily: 'Arial, sans-serif',
        }}
      >
        {children}
      </body>
    </html>
  );
}
