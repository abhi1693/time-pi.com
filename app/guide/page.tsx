import { brand, origin, pageMetadata } from '../site'
import styles from './guide.module.css'

export const metadata = pageMetadata(
  'NTP setup guide',
  'Sync Windows, macOS, Linux or a router with ntp1.time-pi.com over UDP 123. Verify the time source and read live clock offsets and satellite lock history.',
  '/guide/',
)

const server = 'ntp1.time-pi.com'
const sections = [
  ['windows', 'Windows'],
  ['macos', 'macOS'],
  ['linux', 'Linux'],
  ['router', 'Routers'],
  ['mobile', 'Phones and tablets'],
  ['measurements', 'Live measurements'],
  ['faq', 'FAQ'],
] as const

const questions = [
  {
    question: 'Which NTP server address and port should I use?',
    answer: `Enter ${server} as the server name. Network Time Protocol (NTP) uses UDP port 123. Leave out https:// and any trailing slash.`,
  },
  {
    question: 'Why does the dashboard load while NTP times out?',
    answer:
      'The dashboard uses HTTPS. Clock synchronization uses a separate UDP connection. Check that the server name resolves and your network allows outbound UDP 123 and its replies.',
  },
  {
    question: 'Is this always a stratum 1 server?',
    answer:
      'The server reports stratum 1 when synchronized directly to satellite time. If it switches to a network time source, its stratum is one higher than that source’s. Check the current source on the dashboard.',
  },
  {
    question: 'How accurate will my clock be?',
    answer:
      'Your result depends on network delay, differences between the outbound and return paths, and how your device adjusts its clock. Check the offset reported by your NTP client over several samples. Stratum alone gives no accuracy guarantee.',
  },
  {
    question: 'Why is my clock off by an entire hour?',
    answer:
      'NTP synchronizes the underlying clock. Your device applies the local time zone and daylight saving rules. Check those settings if the minutes and seconds look right.',
  },
]

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    brand,
    {
      '@type': 'BreadcrumbList',
      '@id': `${origin}/guide/#breadcrumbs`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'NTP dashboard', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: 'NTP setup guide', item: `${origin}/guide/` },
      ],
    },
    {
      '@type': 'FAQPage',
      '@id': `${origin}/guide/#faq`,
      url: `${origin}/guide/`,
      name: 'NTP setup guide',
      inLanguage: 'en',
      about: { '@id': brand['@id'] },
      isPartOf: { '@id': `${origin}/#site` },
      breadcrumb: { '@id': `${origin}/guide/#breadcrumbs` },
      mainEntity: questions.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    },
  ],
}

export default function Guide() {
  return (
    <main className={styles.guide} id="top">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
        }}
      />
      <nav id="breadcrumbs" className={styles.crumbs} aria-label="Breadcrumb">
        <a href="/">
          <img className="logo" src="/favicon.svg" width="24" height="24" alt="" />
          NTP dashboard
        </a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Setup guide</span>
      </nav>
      <h1>NTP setup guide</h1>
      <p>
        Enter this hostname in your device’s network time settings. Keep other trusted sources if your
        client supports them.
      </p>
      <div className={styles.address}>
        <code>{server}</code>
        <span>UDP 123</span>
      </div>
      <div className={styles.layout}>
        <nav aria-label="Jump to setup instructions" className={styles.contents}>
          {sections.map(([id, label]) => (
            <a key={id} href={`#${id}`}>
              {label}
            </a>
          ))}
        </nav>
        <div className={styles.steps}>
          <section id="windows">
            <h2>Windows</h2>
            <ol>
              <li>
                Open <strong>Control Panel → Date and Time → Internet Time</strong>.
              </li>
              <li>
                Choose <strong>Change settings</strong> and enable synchronization.
              </li>
              <li>
                Enter <code>{server}</code> under <strong>Server</strong>, select{' '}
                <strong>Update now</strong> and confirm.
              </li>
            </ol>
            <p>
              In Command Prompt, check the source{' '}
              <a href="https://learn.microsoft.com/en-us/windows-server/networking/windows-time-service/windows-time-service-tools-and-settings">
                Windows Time
              </a>{' '}
              is using.
            </p>
            <pre>
              <code>w32tm /query /source</code>
            </pre>
            <p>This command measures five offsets without changing your clock.</p>
            <pre>
              <code>w32tm /stripchart /computer:{server} /samples:5 /dataonly</code>
            </pre>
            <p className={styles.note}>
              On a managed PC, your organization may control the time source.
            </p>
          </section>
          <section id="macos">
            <h2>macOS</h2>
            <ol>
              <li>
                Open{' '}
                <strong>
                  System Settings → General →{' '}
                  <a href="https://support.apple.com/guide/mac-help/mchlp2996/mac">Date &amp; Time</a>
                </strong>
                .
              </li>
              <li>
                Turn on <strong>Set time and date automatically</strong> and click <strong>Set</strong>.
              </li>
              <li>
                Enter <code>{server}</code>, click <strong>Done</strong> and check the displayed source.
              </li>
            </ol>
          </section>
          <section id="linux">
            <h2>Linux</h2>
            <p>Follow the steps for the service already managing your clock.</p>
            <h3 id="chrony">Chrony</h3>
            <p>
              Add this line to <code>/etc/chrony/chrony.conf</code> on{' '}
              <a href="https://ubuntu.com/server/docs/how-to/networking/chrony-client/">Ubuntu</a> or
              Debian, or to <code>/etc/chrony.conf</code> on Fedora or RHEL.
            </p>
            <pre>
              <code>server {server} iburst</code>
            </pre>
            <p>
              Restart the service and check{' '}
              <a href="https://chrony-project.org/doc/4.6/chronyc.html#sources">the source list</a>. On
              Fedora and RHEL, use <code>chronyd</code> as the service name.
            </p>
            <pre>
              <code>{'sudo systemctl restart chrony\nchronyc -N sources -v'}</code>
            </pre>
            <p>
              Look for <code>{server}</code>. An asterisk marks the selected source. A plus sign marks
              another source contributing to the clock.
            </p>
            <h3 id="timesyncd">systemd-timesyncd</h3>
            <p>
              In{' '}
              <a href="https://www.freedesktop.org/software/systemd/man/latest/timesyncd.conf.html">
                <code>/etc/systemd/timesyncd.conf</code>
              </a>
              , add the server to the <code>NTP=</code> line under <code>[Time]</code>. Separate multiple
              names with spaces.
            </p>
            <pre>
              <code>{`[Time]\nNTP=${server}`}</code>
            </pre>
            <p>
              Restart the service and check the active server and offset in{' '}
              <a href="https://www.freedesktop.org/software/systemd/man/latest/timedatectl.html#timesync-status">
                the sync status
              </a>
              .
            </p>
            <pre>
              <code>{'sudo systemctl restart systemd-timesyncd\ntimedatectl timesync-status'}</code>
            </pre>
          </section>
          <section id="router">
            <h2>Routers</h2>
            <p>
              Find <strong>Network time</strong> or <strong>NTP client</strong> in the router’s settings.
              Enter <code>{server}</code>, use UDP port 123 if prompted, then save. Check the last
              successful sync time on the router’s status page.
            </p>
          </section>
          <section id="mobile">
            <h2>Phones and tablets</h2>
            <p>
              Standard{' '}
              <a href="https://source.android.com/docs/core/connect/time/network-time-detection">
                Android
              </a>
              , <a href="https://support.apple.com/en-us/101619">iPhone and iPad</a> settings have no
              field for a custom NTP server. Leave automatic time enabled and open the{' '}
              <a href="/">live clock</a> to compare your device’s time.
            </p>
          </section>
          <section id="measurements">
            <h2>Reading the live measurements</h2>
            <p>
              <a href="/#clock-offset">System vs PPS</a> measures the server clock against a pulse per
              second (PPS). A satellite message identifies the second, and the{' '}
              <a href="https://chrony-project.org/doc/4.6/chrony.conf.html#refclock">pulse</a> marks when
              it starts.
            </p>
            <p>
              <a href="/#lock-history">Lock history</a> shows when the server followed a global
              navigation satellite system (GNSS) time signal. During holdover the clock runs on its last
              correction. Network fallback means another NTP server is supplying time.
            </p>
            <p>
              <a href="/#ntp-servers">Server comparisons</a> show how far this clock is ahead of or
              behind other servers. Positive offsets mean this clock is ahead.
            </p>
            <p>
              The <a href="/">browser clock</a> estimates your device’s offset over HTTPS. The ± value is
              half the round-trip time of the sample used. Unequal delays can shift the estimate.
            </p>
          </section>
          <section id="faq">
            <h2>Frequently asked questions</h2>
            {questions.map(({ question, answer }) => (
              <div key={question}>
                <h3>{question}</h3>
                <p>{answer}</p>
              </div>
            ))}
          </section>
          <footer className={styles.footer}>
            <a href="https://www.rfc-editor.org/rfc/rfc5905">NTP specification</a>
            <a href="https://www.rfc-editor.org/rfc/rfc8633">NTP best practices</a>
            <a href="#top">Back to top ↑</a>
          </footer>
        </div>
      </div>
    </main>
  )
}
