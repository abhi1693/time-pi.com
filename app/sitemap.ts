import type { MetadataRoute } from 'next'
import { origin } from './site'

export const dynamic = 'force-static'

export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/guide/'].map((path) => ({ url: origin + path }))
}
