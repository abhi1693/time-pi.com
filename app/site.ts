import type { Metadata } from 'next'

export const origin = 'https://time-pi.com'
export const logo = origin + '/logo.png'
export const brand = {
  '@type': 'Brand',
  '@id': origin + '/#brand',
  name: 'Time Pi',
  logo: { '@type': 'ImageObject', url: logo, width: 512, height: 512 },
}
export const clocks = ['ntp1'] as const
export const description =
  'Check the live clock, GNSS lock, satellite reception and timing history of ntp1.time-pi.com. Sync your devices with Time Pi over NTP on UDP port 123.'

export function pageMetadata(label: string, description: string, path: string): Metadata {
  const title = label + ' | Time Pi'
  const url = new URL(path, origin).href
  const alt = 'Time Pi live NTP dashboard for ntp1.time-pi.com, with a satellite orbiting a clock'
  const image = { url: origin + '/social.png', width: 1200, height: 630, type: 'image/png', alt }
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', url, title, description, siteName: 'Time Pi', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
    robots: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  }
}
