import Dashboard from './Dashboard'
import { brand, description, origin, pageMetadata } from './site'

export const metadata = pageMetadata('Live NTP dashboard and satellite clock', description, '/')

const schema = {
  '@context': 'https://schema.org',
  '@graph': [
    brand,
    {
      '@type': 'WebSite',
      '@id': origin + '/#site',
      url: origin + '/',
      name: 'Time Pi',
      inLanguage: 'en',
      description,
    },
    {
      '@type': 'WebPage',
      '@id': origin + '/#dashboard',
      url: origin + '/',
      name: 'Time Pi live NTP dashboard',
      description,
      isPartOf: { '@id': origin + '/#site' },
      primaryImageOfPage: {
        '@type': 'ImageObject',
        url: origin + '/social.png',
        width: 1200,
        height: 630,
      },
      mainEntity: {
        '@type': 'Service',
        name: 'Time Pi public NTP server',
        brand: { '@id': brand['@id'] },
        serviceType: 'Network Time Protocol',
        description: 'Synchronize clocks using ntp1.time-pi.com on UDP port 123.',
        url: origin + '/guide/',
      },
    },
  ],
}

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <Dashboard />
    </>
  )
}
