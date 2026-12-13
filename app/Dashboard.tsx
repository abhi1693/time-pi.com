'use client'

import { useEffect, useState } from 'react'
import { clocks } from './site'
import Setup from './Setup'
import { startDashboard } from './readings'

function Ranges() {
  return (
    <div className="range" role="group" aria-label="History range">
      {['1h', '24h', '7d', '30d'].map((period) => (
        <button key={period} data-r={period} aria-pressed={period === '1h'}>
          {period}
        </button>
      ))}
    </div>
  )
}

export default function Dashboard() {
  const [selected, setSelected] = useState<string>(clocks[0])
  const hostname = selected + '.time-pi.com'
  useEffect(() => {
    const key = new URLSearchParams(window.location.search).get('server')
    if (key && selected !== key && clocks.some((clock) => clock === key)) {
      setSelected(key)
      return
    }
    return startDashboard()
  }, [selected])
  return (
    <>
      <main>
        <header>
          <h1>
            <svg aria-hidden="true" width="34" height="26" viewBox="0 0 34 26">
              <path
                d="M2 21H9V5h14v16h9"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>
            Time Pi<span className="sr-only"> NTP dashboard</span>
          </h1>
          <div className="server-picker">
            <select
              id="server"
              autoComplete="off"
              aria-label="Time server"
              value={selected}
              onChange={(event) => {
                const url = new URL(window.location.href)
                url.searchParams.set('server', event.target.value)
                window.location.assign(url)
              }}
            >
              {clocks.map((key) => (
                <option key={key} value={key}>
                  {key}.time-pi.com
                </option>
              ))}
            </select>
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m4 6 4 4 4-4" />
            </svg>
          </div>
          <div id="status" className="pill" role="status">
            <span className="dot"></span>
            <span id="status-text">Connecting…</span>
          </div>
        </header>

        <nav aria-label="Dashboard sections" className="jump">
          <a href="#offset-history">Offsets</a>
          <a href="#stability">Stability</a>
          <a href="#satellites">Satellites</a>
          <a href="/guide/">
            Setup guide <span aria-hidden="true">↗</span>
          </a>
        </nav>
        <section className="clock">
          <div className="clock-row">
            <div id="local-clock">
              <span id="clock-time">--:--:--</span> <small id="clock-zone"></small>
            </div>
            <Setup hostname={hostname} />
          </div>
          <div id="clock-sub" className="muted small">
            &nbsp;
          </div>
        </section>

        <noscript>
          <p>
            Live readings require JavaScript. Use {hostname} on UDP port 123 to sync a clock.{' '}
            <a href="/guide/">Read the setup guide</a>.
          </p>
        </noscript>
        <section className="tiles" aria-label="Current readings" id="tiles"></section>
        <div id="sync-note" className="muted small"></div>

        <div className="bar">
          <h2 id="offset-history">Offset history</h2>
          <Ranges />
        </div>
        <div className="chart">
          <div className="head">
            <h3
              id="clock-offset"
              data-help="The line shows the mean offset from the GNSS pulse while locked. The band spans the minimum and maximum. Signal delays also affect absolute UTC accuracy."
            >
              Clock offset vs GNSS
            </h3>
            <div className="legend" id="legend-servo"></div>
          </div>
          <div className="plot" id="plot-servo"></div>
        </div>
        <div className="chart">
          <div className="head">
            <h3
              id="ntp-servers"
              data-help="Positive means this clock is ahead. Network delays affect the reading. These comparison servers never set the clock."
            >
              Compared to other NTP servers
            </h3>
            <div className="legend" id="legend-peers"></div>
          </div>
          <div className="plot" id="plot-peers"></div>
        </div>
        <div className="chart">
          <div className="head">
            <h3
              id="ntp-sources"
              data-help="* selected · + combined · − unused · ? unavailable or comparison only · x rejected · ~ unstable. Offsets and standard deviations come from Chrony."
            >
              NTP sources
            </h3>
          </div>
          <div className="scroll">
            <table id="peers"></table>
          </div>
        </div>

        <div className="bar">
          <h2 id="stability">Stability</h2>
          <Ranges />
        </div>
        <div className="scroll">
          <table id="stats"></table>
        </div>
        <div className="days" id="days"></div>
        <div className="days-legend muted small">
          <span>Time locked to GNSS, last 30 days</span>
          <span>
            <span className="dot ok"></span>≥ 99.9%<span className="dot warn"></span>≥ 99%
            <span className="dot bad"></span>&lt; 99%<span className="dot"></span>no data
          </span>
        </div>
        <div className="chart">
          <div className="head">
            <h3
              id="allan-deviation"
              data-help="Allan deviation measures how much the clock rate varies across averaging periods. Lower values mean steadier timing. The first points need several hours of locked samples."
            >
              Frequency stability (Allan deviation)
            </h3>
            <div className="legend" id="legend-adev"></div>
          </div>
          <div className="plot" id="plot-adev"></div>
        </div>

        <div className="bar">
          <h2 id="satellites">Satellites</h2>
          <Ranges />
        </div>
        <section className="chart" aria-labelledby="reception">
          <div className="head">
            <h3 id="reception">Antenna reception</h3>
            <span className="muted small" id="reception-updated"></span>
          </div>
          <dl className="reception-now">
            <div>
              <dt>Signals heard</dt>
              <dd id="signal-count">—</dd>
            </div>
            <div>
              <dt>Position</dt>
              <dd id="position-state">—</dd>
            </div>
            <div>
              <dt>Clock source</dt>
              <dd id="timing-state">—</dd>
            </div>
          </dl>
        </section>
        <section className="chart" aria-labelledby="lock-history">
          <div className="head">
            <h3
              id="lock-history"
              data-help="A 2D fix can provide time. Each row shows the share of recorded minutes with clock lock or a 3D fix. Tap a block or use the arrow keys to inspect a time."
            >
              Lock history
            </h3>
            <div className="timeline-legend small muted">
              <span className="yes">Yes</span>
              <span>No</span>
              <span className="gap">No data</span>
            </div>
          </div>
          <div
            id="lock-timeline"
            role="slider"
            tabIndex={0}
            aria-label="Inspect position and clock history"
            aria-valuemin={0}
            aria-valuemax={0}
            aria-valuenow={0}
            hidden
          ></div>
          <div id="lock-detail" className="lock-detail small"></div>
          <div id="reception-summary" className="muted small">
            Waiting for receiver history…
          </div>
        </section>
        <section className="chart" id="count-history" aria-labelledby="counts">
          <div className="head">
            <h3
              id="counts"
              data-help="Tracked counts signals heard. Used counts satellites contributing to the position fix. Weak signals may be tracked without a fix."
            >
              Satellite counts
            </h3>
            <div id="legend-reception" className="legend"></div>
          </div>
          <div
            className="plot"
            id="plot-reception"
            role="img"
            aria-label="Signals heard and satellites used for position"
          ></div>
        </section>
        <section className="chart" aria-labelledby="constellation-signals">
          <div className="head">
            <h3 id="constellation-signals">Satellites by constellation</h3>
          </div>
          <div className="scroll">
            <table id="constellations"></table>
          </div>
          <p className="muted small" id="gnss-sub"></p>
        </section>
        <section className="chart" aria-labelledby="constellation-offsets">
          <div className="head">
            <h3
              id="constellation-offsets"
              data-help="Galmon reports each constellation’s median time relative to its own UTC reference. BeiDou is listed in the table because its Galmon offset stays at zero."
            >
              Constellation time offsets
            </h3>
            <div className="legend" id="legend-galmon"></div>
          </div>
          <div className="plot" id="plot-galmon"></div>
        </section>
        <section className="chart" aria-labelledby="gnss-sources">
          <div className="head">
            <h3 id="gnss-sources">GNSS sources</h3>
          </div>
          <div className="scroll">
            <table id="galmon"></table>
          </div>
          <div className="source-line muted small">
            <span id="galmon-sub"></span>
            <span>
              <a href="https://galmon.eu">Galmon</a> ·{' '}
              <a href="https://www.bipm.org/en/time-ftp/circular-t">BIPM Circular T</a>
            </span>
          </div>
        </section>

        <footer>
          <p>
            Time Pi serves Network Time Protocol (NTP) requests at <strong>{hostname}</strong> on UDP
            port 123. <a href="/guide/#measurements">How to read the charts</a>
          </p>
          <div className="services" id="services"></div>
          <div className="muted">
            Live readings every 5 seconds · History every minute ·{' '}
            <a id="status-link" href={'/api/status?server=' + selected}>
              Status JSON
            </a>{' '}
            ·{' '}
            <a id="history-link" href={'/api/history?server=' + selected + '&range=1h'}>
              History JSON
            </a>{' '}
            · <a href="https://github.com/abhi1693/time-pi.com">Source code</a> ·{' '}
            <a href="https://github.com/geerlingguy/time-pi">Upstream</a>
          </div>
        </footer>
      </main>

      <div id="hint" role="tooltip"></div>
    </>
  )
}
