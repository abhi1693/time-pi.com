import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { logo, origin } from './site'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(origin),
  applicationName: 'Time Pi',
  icons: {
    icon: [
      { url: '/favicon.ico', type: 'image/x-icon', sizes: '16x16 32x32 48x48' },
      { url: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
    ],
    apple: { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  },
  other: { logo },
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
      <head>
        <meta property="og:logo" content={logo} />
      </head>
      <body>{children}</body>
    </html>
  )
}
