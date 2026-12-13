import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { origin } from './site'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(origin),
  applicationName: 'Time Pi',
  icons: { icon: { url: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' } },
  manifest: '/manifest.webmanifest',
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0d141d' },
  ],
}

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
