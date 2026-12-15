// Chart renderer adapted from geerlingguy/time-pi (GPL-3.0-or-later).
// One controller owns live readings, timers and SVG for the selected clock.
export function startDashboard(usesPhc = false) {
  const $ = (id) => document.getElementById(id)
  const controller = new AbortController()
  const { signal } = controller
  const on = (target, type, fn, options = {}) =>
    target.addEventListener(type, fn, { ...options, signal })
  let tickTimer
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const GNSS = {
    0: 'GPS',
    1: 'SBAS',
    2: 'Galileo',
    3: 'BeiDou',
    4: 'IMES',
    5: 'QZSS',
    6: 'GLONASS',
    7: 'NavIC',
  }
  const GNSS_ORDER = [0, 2, 6, 3, 5, 1, 7, 4] // GPS, Galileo, GLONASS, BeiDou, then regional/augmentation
  const GNSS_COLOR = {
    0: '--s1',
    2: '--s2',
    3: '--s3',
    6: '--s4',
    5: '--s5',
    1: '--s6',
    7: '--s7',
    4: '--s8',
  }
  const GALMON = [
    ['GPS', 0, 'gps_utc', null, 'gps'],
    ['Galileo', 2, 'gst_utc', 'gst_gps', 'gal'],
    ['GLONASS', 6, 'glo_utc', 'glo_gps', 'glo'],
    ['BeiDou', 3, 'bds_utc', null, 'bds'],
  ]
  const systemLabel = usesPhc ? 'System vs PHC' : 'System vs PPS'
  const SERVO = { sys: [systemLabel, '--s1', 'System'] }
  const HELP = {
    sys: usesPhc
      ? 'System clock offset from the precision hardware clock (PHC).'
      : 'How far the system clock is from the receiver’s pulse, as measured by Chrony. A smaller absolute value is better.',
    freq: 'Chrony’s estimate of the system clock’s frequency error in parts per billion.',
    PPS: 'PPS is the once-per-second timing pulse from the satellite receiver.',
    sd: 'σ (sigma) is how much the offset wiggles around its average. Lower means steadier.',
    mean: 'the average offset. Should sit near 0; a steady non-zero value is a small bias.',
    max: 'the biggest offset seen in either direction.',
    lockedFor: 'How long the clock has stayed locked to the GPS pulse without a break.',
    avail30:
      'Share of recorded time in the last 30 days the clock was locked to GPS. Only minutes recorded by this dashboard count.',
    locked: 'Share of each time window the clock was locked to GPS.',
    sats: 'Satellites used for the fix, out of all the satellites the receiver can hear.',
    fix: 'A 3D fix includes altitude. The satellite count shows how many signals contribute to the fix.',
    cno: 'Mean signal strength of the satellites in use, or of all tracked signals while waiting for a fix. Higher is better.',
    tdop: "Time dilution of precision: how well the satellites' spread across the sky helps pin down time. Lower is better; under 1 is great.",
    pdop: 'Position dilution of precision: the same idea for position. Lower is better; under 2 is great.',
    timemode:
      "The receiver is in TIME mode: its antenna position was surveyed once and fixed, so it only solves for time and doesn't report a position dilution (PDOP).",
    stratum: 'Chrony can still show stratum 1 during holdover. Check the live GNSS lock status above.',
    ref: 'Chrony’s most recent reference. PPS is the receiver’s timing pulse. Network means another NTP server is supplying time.',
    vsNtp:
      'Median offset from reachable comparison servers. A positive value means this clock is ahead. Network delays affect these readings.',
    gpsd: 'Satellite receiver data via gpsd, updated in the last 10 seconds.',
    chrony: 'The NTP server (chrony) is answering.',

    used: 'Satellites the receiver is using to work out time and position.',
    tracked: 'Satellites the receiver can hear right now.',
    cnoCol: 'Average signal strength for that constellation. Higher is better.',
    st: 'Stratum: how many steps that server is from a reference clock.',
    reach: 'Whether the last 8 queries got answers, shown in octal. 377 means all 8 did.',
    poll: 'How long chrony waits between asking that server for the time.',
    peerOff: 'How far this clock is from that server. Positive means this clock is ahead.',
    err: "chrony's uncertainty for that offset, mostly from network delay.",
    peerSd: "How noisy that server's measurements are. Lower is steadier.",
    sysUtc:
      "How far that system's time is from its own UTC realization, UTC(k), as the system broadcasts. Each uses a different lab's UTC, so they disagree by a few ns.",
    cirt: "True UTC minus the UTC this system broadcasts, worked out after the fact by BIPM from the world's time labs. From the latest monthly Circular T, which covers the month before.",
    sysGps:
      "How far that system's time is from GPS time, as broadcast. Receivers use this to mix constellations in one fix.",
  }
  let range = new URLSearchParams(location.search).get('range') || '1h',
    status = null,
    history = null,
    serverEpoch = 0,
    bestRtt = Infinity
  const STATUS_MS = 5000,
    HISTORY_MS = 60000
  const WINDOWS = { '1h': 3600, '24h': 86400, '7d': 604800, '30d': 2592000 }
  if (!Object.hasOwn(WINDOWS, range)) range = '1h'
  for (const button of document.querySelectorAll('.range button'))
    button.setAttribute('aria-pressed', button.dataset.r === range)
  let statusRequest,
    historyRequest,
    lastWallTime,
    unavailable = false
  const STALE_MS = STATUS_MS * 3
  let lastStatus = 0,
    lastHistory = -Infinity,
    lastSuccess = 0,
    bestAt = 0

  // --- formatting ---
  function unitFor(a) {
    return a >= 1 ? [1, 's'] : a >= 1e-3 ? [1e3, 'ms'] : a >= 1e-6 ? [1e6, 'µs'] : [1e9, 'ns']
  }
  function num(n, maxAbs, maxDp = 2) {
    const a = Math.abs(maxAbs ?? n)
    return n.toFixed(Math.min(maxDp, a >= 100 ? 0 : a >= 10 ? 1 : 2))
  }
  function si(sec, signed) {
    if (sec == null || !isFinite(sec)) return '—'
    const [m, u] = unitFor(Math.abs(sec))
    const s = num(sec * m, null, u === 'ns' ? 1 : 2) // sub-0.1 ns is below timestamp resolution
    if (!+s) return '0 ' + u // no "−0.0"
    return (signed && sec > 0 ? '+' : '') + s.replace('-', '−') + ' ' + u
  }
  function liveOff(sec) {
    // servo offsets are whole ns
    return Math.abs(sec) < 1e-6
      ? (sec >= 5e-10 ? '+' : '') +
          Math.round(sec * 1e9)
            .toString()
            .replace('-', '−') +
          ' ns'
      : si(sec, true)
  }
  const goodPeers = (peers) =>
    peers.filter(
      (p) =>
        p.mode === '^' &&
        p.offset != null &&
        p.reach !== '0' &&
        p.state !== 'x' &&
        status.comparisons.includes(p.name),
    )
  function median(peers) {
    const v = goodPeers(peers)
      .map((p) => p.offset)
      .sort((a, b) => a - b)
    return v.length
      ? v.length % 2
        ? v[v.length >> 1]
        : (v[v.length / 2 - 1] + v[v.length / 2]) / 2
      : null
  }
  function dur(s) {
    if (s == null || !isFinite(s)) return '—'
    const d = Math.floor(s / 86400),
      h = Math.floor((s % 86400) / 3600),
      m = Math.floor((s % 3600) / 60)
    return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m` : `${Math.floor(s)}s`
  }
  function pct(x) {
    return x == null
      ? '—'
      : (x >= 0.9999 ? (x * 100).toFixed(x === 1 ? 0 : 3) : (x * 100).toFixed(2)) + '%'
  }
  function grade(x) {
    return x == null ? '' : x >= 0.999 ? 'ok' : x >= 0.99 ? 'warn' : 'bad'
  }
  function el(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag)
    for (const [k, v] of Object.entries(attrs))
      k === 'class' ? (e.className = v) : k === 'style' ? (e.style.cssText = v) : e.setAttribute(k, v)
    for (const k of kids) e.append(k instanceof Node ? k : document.createTextNode(k ?? ''))
    return e
  }
  function row(cells, head) {
    return el(
      'tr',
      {},
      ...cells.map((c) => (c instanceof HTMLTableCellElement ? c : el(head ? 'th' : 'td', {}, c))),
    )
  }
  function tip(text, help) {
    return el('span', { 'data-tip': help, tabindex: 0 }, text)
  }
  function numCell(text) {
    return el('td', { class: 'num' }, text)
  }

  // --- clock ---
  const localTime = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' })
  const localDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' })
  const localZone = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
  const localStamp = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  function tick() {
    const elapsed = performance.now()
    if (!status || elapsed - lastSuccess > STALE_MS || Math.abs(Date.now() - lastWallTime) > STALE_MS) {
      if (status) markUnavailable()
      $('clock-time').textContent = '--:--:--'
      $('clock-zone').textContent = ''
      $('clock-comparison').textContent = ' '
      $('clock-help').hidden = true
      tickTimer = setTimeout(tick, 1000)
      return
    }
    // Keep server time independent of adjustments to the device's wall clock.
    const now = new Date(serverEpoch + elapsed)
    $('clock-time').textContent = localTime.format(now)
    $('clock-zone').textContent =
      localZone.formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? ''
    clockSub(now)
    tickTimer = setTimeout(tick, 1005 - now.getMilliseconds())
  }
  function clockSub(now) {
    const date = localDate.format(now)
    const off = Date.now() - now.getTime(),
      err = bestRtt / 2
    const verdict =
      Math.abs(off) <= err
        ? `is in sync (±${err.toFixed(0)} ms)`
        : `is ${Math.abs(off).toFixed(0)} ms ${off > 0 ? 'ahead' : 'behind'} (±${err.toFixed(0)} ms)`
    $('clock-comparison').textContent = `${date} · Your device ${verdict}`
  }

  // --- tiles ---
  // gpsd reports PDOP 99.99 when there's no position solution, e.g. a timing receiver in TIME mode.
  function timeMode(g) {
    return g.pdop >= 99 && g.tdop != null && g.tdop < 99
  }
  function tile(label, value, sub, labelHelp, subHelp) {
    return el(
      'div',
      { class: 'tile' },
      el('div', { class: 'label' }, tip(label, labelHelp)),
      el('div', { class: 'value' }, value),
      el('div', { class: 'sub muted' }, subHelp ? tip(sub, subHelp) : sub),
    )
  }
  function renderTiles(s) {
    const st = s.stats,
      h1 = st['1h'],
      g = s.gnss,
      c = s.chrony,
      sys = s.servo.sys
    const pulse = s.pulse_age != null && s.pulse_age < 3
    const phc = s.servo.phc
    const referenceReady = usesPhc ? c?.ref === 'PHC' && phc?.state === 2 && phc.age < 25 : pulse
    const current = referenceReady && sys?.age < 25 && sys.state === 2 && s.status === 'ok'
    const locked =
      s.status === 'ok' ? (st.locked_since ? Math.max(0, s.now - st.locked_since) : 0) : null
    const fix = { 0: 'No fix', 1: 'No fix', 2: '2D fix', 3: '3D fix' }[g.fix] ?? 'Fix ' + g.fix
    const tracked = s.sats.filter((sat) => sat.ss > 0)
    const signal =
      g.cno ?? (tracked.length ? tracked.reduce((sum, sat) => sum + sat.ss, 0) / tracked.length : null)
    const receiving = s.sources.some((v) => v.name === 'gpsd' && v.ok)
    const fallback = s.status_text === 'Network NTP fallback'
    const held = c?.stratum === 1 && c.ref === 'PPS' && !current && !fallback
    const since = held && c.ref_time > 0 && c.ref_time <= s.now ? Math.floor(s.now - c.ref_time) : null
    const refLabel = held
      ? 'Holdover' + (since == null ? '' : ' · ' + (since < 120 ? since + 's' : dur(since)))
      : c
        ? 'ref ' + c.ref + ' · leap ' + c.leap.toLowerCase()
        : 'chrony not responding'
    const advice = fallback
      ? 'The clock is using network NTP.'
      : !receiving
        ? 'Waiting for receiver data.'
        : !c
          ? 'Chrony is unavailable. The time source is unknown.'
          : current
            ? 'The clock is using satellite time.'
            : g.fix < 2
              ? g.seen
                ? 'The receiver hears signals but cannot calculate a position.'
                : 'The receiver cannot hear any satellites yet.'
              : usesPhc
                ? 'Waiting for hardware clock synchronization.'
                : !pulse
                  ? 'The receiver has a position. Waiting for its timing pulse.'
                  : 'The receiver has a position. Waiting for Chrony to accept the timing pulse.'
    $('sync-note').textContent =
      advice + (s.status_text === 'Holdover' ? ' Running on the last correction.' : '')
    $('reception-updated').textContent = 'Updated ' + localTime.format(s.now * 1000)
    const peak = Math.max(0, ...tracked.map((sat) => sat.ss))
    $('signal-count').replaceChildren(
      receiving ? String(g.seen) : '—',
      el('small', {}, receiving && peak ? 'Strongest ' + peak.toFixed(0) + ' dB-Hz' : 'No signal data'),
    )
    $('position-state').replaceChildren(
      receiving ? fix : 'Unknown',
      el(
        'small',
        {},
        receiving
          ? g.used + (g.used === 1 ? ' satellite used' : ' satellites used')
          : 'Waiting for data',
      ),
    )
    const source = current
      ? 'GNSS locked'
      : fallback
        ? 'Network time'
        : s.status_text === 'Holdover'
          ? 'Holdover'
          : 'Waiting'
    $('timing-state').replaceChildren(
      c ? source : 'Unavailable',
      el(
        'small',
        {},
        c?.ref_time
          ? 'Last sync ' + localTime.format(c.ref_time * 1000)
          : usesPhc
            ? 'Reference: ' + (c?.ref ?? 'unknown')
            : 'No sync recorded',
      ),
    )
    const tiles = [
      tile(
        systemLabel,
        current ? liveOff(sys.offset) : '—',
        'σ 1h ' + si(h1.sys?.sd),
        HELP.sys,
        HELP.sd,
      ),
      tile(
        'vs other NTP servers',
        median(s.peers) != null ? si(median(s.peers), true) : '—',
        `median of ${goodPeers(s.peers).length} servers`,
        HELP.vsNtp,
      ),
      tile(
        'Locked for',
        locked != null ? dur(locked) : '—',
        st['30d'].minutes < 0.9 * 43200
          ? `${pct(st['30d'].avail)} of ${dur(st['30d'].minutes * 60)} recorded`
          : '30 days: ' + pct(st['30d'].avail),
        HELP.lockedFor,
        HELP.avail30,
      ),
      tile('Satellites', `${g.used} used`, `${fix} · ${g.seen} heard`, HELP.sats, HELP.fix),
      tile(
        'Signal',
        signal != null ? signal.toFixed(1) + ' dB-Hz' : '—',
        g.cno != null ? 'Mean C/N₀ · used' : 'Mean C/N₀ · tracked',
        HELP.cno,
      ),
      usesPhc
        ? tile(
            'PHC vs GNSS',
            phc?.state === 2 && phc.age < 25 ? liveOff(phc.offset) : '—',
            'σ 1h ' + si(h1.phc?.sd),
            'Hardware clock offset from the satellite timing pulse.',
          )
        : tile(
            'PPS',
            pulse ? 'Active' : 'Waiting',
            s.pulse_age == null
              ? 'No pulses received'
              : 'Last pulse ' + (s.pulse_age < 1 ? '<1s' : dur(s.pulse_age)) + ' ago',
            HELP['PPS'],
          ),
      tile(
        'Stratum',
        c ? String(c.stratum) : '—',
        refLabel,
        HELP.stratum,
        held
          ? 'Time since the last PPS correction. Chrony may still report stratum 1 until a network source takes over.'
          : c && HELP.ref,
      ),
      tile(
        'Frequency error',
        sys?.age < 25 && sys.freq != null ? (sys.freq > 0 ? '+' : '') + sys.freq + ' ppb' : '—',
        sys?.age != null ? 'Sample age ' + dur(Math.max(0, sys.age)) : 'Waiting for data',
        HELP.freq,
      ),
    ]
    $('tiles').replaceChildren(...tiles)
  }

  // --- stability table + day strip ---
  function renderStats(st) {
    const wins = ['1h', '24h', '7d', '30d'],
      t = $('stats')
    const head = (w) =>
      st[w].minutes < (0.9 * WINDOWS[w]) / 60
        ? el('th', {}, tip(w + '*', `Only ${dur(st[w].minutes * 60)} of data in this window so far`))
        : w
    const rows = [
      row(['', ...wins.map(head)], true),
      row([
        el('th', { scope: 'row' }, tip('Locked', HELP.locked)),
        ...wins.map((w) => numCell(pct(st[w].avail))),
      ]),
    ]
    for (const [src, [name, , short]] of Object.entries(SERVO)) {
      if (!wins.some((w) => st[w][src])) continue
      const label = (text, help) =>
        el('th', { scope: 'row' }, tip(short + ' ' + text, `${name}: ${help}`))
      rows.push(row([label('σ', HELP.sd), ...wins.map((w) => numCell(si(st[w][src]?.sd)))]))
      rows.push(row([label('mean', HELP.mean), ...wins.map((w) => numCell(si(st[w][src]?.mean, true)))]))
      rows.push(row([label('max |x|', HELP.max), ...wins.map((w) => numCell(si(st[w][src]?.max)))]))
    }
    t.replaceChildren(...rows)
    $('days').replaceChildren(
      ...st.days.map(([ts, frac]) => {
        // Each server-side day can span two local dates. Show the first and last minute.
        const period = localStamp.formatRange(ts * 1000, (ts + 86400 - 60) * 1000)
        return el('span', {
          class: grade(frac),
          'data-tip': `${period} · ${frac == null ? 'no data' : pct(frac) + ' locked to GNSS'}`,
        })
      }),
    )
  }

  // --- satellites ---
  function renderConstellations(s) {
    const by = {}
    for (const sat of s.sats) {
      const b = (by[sat.g] ??= { used: 0, seen: 0, ss: 0 })
      if (sat.ss > 0) {
        b.seen++
        b.ss += sat.ss
      }
      if (sat.u) b.used++
    }
    const rows = [
      row(
        [
          'Constellation',
          tip('Used', HELP.used),
          tip('Tracked', HELP.tracked),
          tip('Mean C/N₀', HELP.cnoCol),
        ],
        true,
      ),
    ]
    for (const g of Object.keys(by)
      .map(Number)
      .sort((a, b) => GNSS_ORDER.indexOf(a) - GNSS_ORDER.indexOf(b))) {
      const b = by[g]
      rows.push(
        row([
          el(
            'td',
            {},
            el('span', { class: 'sw', style: `background:var(${GNSS_COLOR[g] ?? '--muted'})` }),
            GNSS[g] ?? 'Other',
          ),
          numCell(b.used),
          numCell(b.seen),
          numCell(b.seen ? (b.ss / b.seen).toFixed(1) + ' dB-Hz' : '—'),
        ]),
      )
    }
    if (rows.length === 1)
      rows.push(row([el('td', { colspan: 4, class: 'muted' }, 'No satellite data from gpsd')]))
    $('constellations').replaceChildren(...rows)
    const g = s.gnss,
      parts = []
    if (timeMode(g)) parts.push('TIME mode (fixed position)')
    else if (g.pdop != null) parts.push(`PDOP ${g.pdop.toFixed(2)}`)
    if (g.tdop != null) parts.push(`TDOP ${g.tdop.toFixed(2)}`)
    if (g.leap != null) parts.push(`GPS−UTC ${g.leap} s`)
    $('gnss-sub').textContent = parts.join(' · ')
  }

  function renderGalmon(s) {
    const g = s.galmon,
      ct = s.cirt,
      ns = (v) => (v == null ? '—' : si(v * 1e-9, true))
    // Circular T identifies a calendar day by its Modified Julian Date.
    const ctDay = ct
      ? new Date(1858, 10, 17 + ct.mjd).toLocaleDateString(undefined, { dateStyle: 'medium' })
      : null
    const rows = [
      row(
        [
          'System',
          tip('vs UTC(k)', HELP.sysUtc),
          tip('vs GPS', HELP.sysGps),
          tip(
            'Prior Circular T',
            ct ? `${HELP.cirt} Circular T ${ct.issue}, values for ${ctDay}.` : HELP.cirt,
          ),
        ],
        true,
      ),
    ]
    if (g || ct)
      for (const [name, c, utc, gps, bipm] of GALMON)
        rows.push(
          row([
            el('td', {}, el('span', { class: 'sw', style: `background:var(${GNSS_COLOR[c]})` }), name),
            numCell(ns(g?.[utc])),
            numCell(gps ? ns(g?.[gps]) : '—'),
            numCell(ns(ct?.[bipm])),
          ]),
        )
    else
      rows.push(row([el('td', { colspan: 4, class: 'muted' }, 'No recent data from galmon.eu or BIPM')]))
    $('galmon').replaceChildren(...rows)
    const parts = [
      g && `GNSS offsets last updated ${dur(s.now - g.ts)} ago`,
      ct && `Circular T last updated ${dur(s.now - ct.published)} ago`,
    ].filter(Boolean)
    $('galmon-sub').textContent = parts.join(' · ')
  }

  // --- NTP sources ---
  function slotFor(name, comparisons) {
    return '--s' + ((comparisons.indexOf(name) % 8) + 1)
  }
  function renderPeers(peers, comparisons = []) {
    const STATE = {
      '*': 'selected',
      '+': 'combined',
      '-': 'unused',
      '?': 'unavailable',
      x: 'rejected',
      '~': 'too variable',
    }
    const rows = [
      row(
        [
          'Source',
          tip('Offset', HELP.peerOff),
          tip('±Error', HELP.err),
          tip('σ', HELP.peerSd),
          tip('Stratum', HELP.st),
          tip('Reach', HELP.reach),
          tip('Poll', HELP.poll),
          'Role',
        ],
        true,
      ),
    ]
    const role = (p) => (p.mode === '#' ? 'Reference' : 'Compare')
    const rank = (p) => comparisons.indexOf(p.name)
    for (const p of [...peers].sort((a, b) => rank(a) - rank(b))) {
      const sw =
        p.mode === '^'
          ? el('span', { class: 'sw', style: 'background:var(' + slotFor(p.name, comparisons) + ')' })
          : el('span', { class: 'sw' })
      const desc =
        p.state === '?' && p.reach !== '0' && role(p) === 'Compare' ? 'comparison only' : STATE[p.state]
      rows.push(
        row([
          el('td', {}, sw, tip(p.state + ' ' + p.name, desc ?? p.state)),
          numCell(si(p.offset, true)),
          numCell(si(p.err)),
          numCell(si(p.sd)),
          numCell(p.stratum),
          numCell(p.reach),
          numCell(2 ** p.poll + 's'),
          el('td', { class: 'muted' }, role(p)),
        ]),
      )
    }
    if (rows.length === 1)
      rows.push(row([el('td', { colspan: 8, class: 'muted' }, 'No sources reported by Chrony')]))
    $('peers').replaceChildren(...rows)
  }

  function renderFooter(s) {
    $('services').replaceChildren(
      ...s.sources.map((v) =>
        el(
          'span',
          {},
          el('span', { class: 'dot ' + (v.ok ? 'ok' : 'bad') }),
          tip(v.name, HELP[v.name]),
          v.ok ? '' : el('span', { class: 'muted' }, 'no data'),
        ),
      ),
    )
  }

  // --- charts ---
  // The server can start with a wall clock behind its stored readings. Use one
  // window for marks, scales, tooltips and lock totals, even with an older API.
  function chartHistory(h, requested) {
    const { since, now, step } = h
    if (
      ![since, now, step].every(Number.isSafeInteger) ||
      now - since !== WINDOWS[requested] ||
      step < 60 ||
      step % 60 ||
      step > now - since
    )
      throw new Error('Invalid history window')
    // Aggregates use epoch-aligned starts. Preserve the partial first bucket.
    const first = Math.floor(since / step) * step
    const inside = (rows) => rows.filter(([t]) => Number.isSafeInteger(t) && t >= first && t <= now)
    const groups = (series) =>
      Object.fromEntries(Object.entries(series ?? {}).map(([k, pts]) => [k, inside(pts)]))
    return {
      ...h,
      reception: inside(h.reception ?? []),
      servo: groups(h.servo),
      peers: groups(h.peers),
      galmon: groups(h.galmon),
    }
  }
  function niceCeil(x) {
    const p = 10 ** Math.floor(Math.log10(x)),
      f = x / p
    return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => f <= n) * p
  }
  function plot(box, series, x0, x1, counts = false) {
    const W = Math.max(260, box.clientWidth),
      H = box.clientHeight,
      L = 64,
      Rt = 6,
      T = 8,
      B = 20
    let max = 0
    for (const s of series)
      for (const p of s.pts)
        for (let i = 1; i < p.length; i++) if (p[i] != null) max = Math.max(max, Math.abs(p[i]))
    if (!series.some((s) => s.pts.length)) {
      box.replaceChildren(el('div', { class: 'empty' }, 'No data yet'))
      return
    }
    const [m, unit] = counts ? [1, ''] : unitFor(max)
    const top = counts ? Math.max(4, 4 * Math.ceil(max / 4)) : niceCeil((max || 1e-9) * m) / m
    const bottom = counts ? 0 : -top
    const X = (t) => L + ((Math.max(x0, t) - x0) / (x1 - x0)) * (W - L - Rt),
      Y = (v) => T + ((top - v) / (top - bottom)) * (H - T - B)
    const ns = 'http://www.w3.org/2000/svg',
      svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('width', W)
    svg.setAttribute('height', H)
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
    const add = (tag, a, text) => {
      const n = document.createElementNS(ns, tag)
      for (const k in a) n.setAttribute(k, a[k])
      if (text != null) n.textContent = text
      svg.append(n)
      return n
    }
    for (const v of counts
      ? [0, top / 4, top / 2, (3 * top) / 4, top]
      : [-top, -top / 2, 0, top / 2, top]) {
      add('line', {
        x1: L,
        x2: W - Rt,
        y1: Y(v),
        y2: Y(v),
        stroke: cssVar(v ? '--line' : '--zero'),
        'stroke-width': 1,
      })
      add(
        'text',
        { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end', class: 'axis' },
        counts
          ? v
          : v
            ? (v > 0 ? '+' : '') + String(+(v * m).toPrecision(3)).replace('-', '−') + ' ' + unit
            : '0',
      )
    }
    const span = x1 - x0,
      ticks = W < 520 ? 2 : 4
    const fmt = span <= 86400 ? { timeStyle: 'short' } : { month: 'short', day: 'numeric' }
    for (let i = 0; i <= ticks; i++) {
      const t = x0 + (span * i) / ticks
      add(
        'text',
        {
          x: X(t),
          y: H - 4,
          'text-anchor': i ? (i === ticks ? 'end' : 'middle') : 'start',
          class: 'axis',
        },
        new Date(t * 1000).toLocaleString(undefined, fmt),
      )
    }
    const segments = (s) => {
      const out = []
      let cur = []
      for (const p of s.pts) {
        if (cur.length && p[0] - cur[cur.length - 1][0] > s.gap) {
          out.push(cur)
          cur = []
        }
        cur.push(p)
      }
      if (cur.length) out.push(cur)
      return out
    }
    for (const s of series) {
      const color = cssVar(s.color)
      for (const seg of segments(s)) {
        if (s.band)
          add('polygon', {
            fill: color,
            'fill-opacity': 0.16,
            points: [
              ...seg.map((p) => `${X(p[0])},${Y(p[3])}`),
              ...seg
                .slice()
                .reverse()
                .map((p) => `${X(p[0])},${Y(p[2])}`),
            ].join(' '),
          })
        if (seg.length === 1) add('circle', { cx: X(seg[0][0]), cy: Y(seg[0][1]), r: 2.5, fill: color })
        else
          add('path', {
            d: seg
              .map(
                (p, i) =>
                  (i
                    ? s.step
                      ? 'H' + X(p[0]).toFixed(1) + 'V'
                      : 'L' + X(p[0]).toFixed(1) + ','
                    : 'M' + X(p[0]).toFixed(1) + ',') + Y(p[1]).toFixed(1),
              )
              .join(''),
            fill: 'none',
            stroke: color,
            'stroke-width': 2,
            'stroke-linejoin': 'round',
          })
      }
    }
    const cross = add('line', {
      y1: T,
      y2: H - B,
      stroke: cssVar('--muted'),
      'stroke-width': 1,
      visibility: 'hidden',
    })
    const tip = el('div', { class: 'tip' })
    box.replaceChildren(svg, tip)
    svg.addEventListener('pointerleave', () => {
      cross.setAttribute('visibility', 'hidden')
      tip.style.display = 'none'
    })
    svg.addEventListener('pointermove', (ev) => {
      const x = ev.offsetX,
        lines = []
      if (x < L || x > W - Rt) {
        cross.setAttribute('visibility', 'hidden')
        tip.style.display = 'none'
        return
      }
      const t = x0 + ((x - L) / (W - L - Rt)) * span
      for (const s of series) {
        let best = null
        for (const p of s.pts) if (!best || Math.abs(X(p[0]) - x) < Math.abs(X(best[0]) - x)) best = p
        if (best && Math.abs(Math.max(x0, best[0]) - t) <= s.gap / 2) lines.push([s, best])
      }
      if (!lines.length) {
        cross.setAttribute('visibility', 'hidden')
        tip.style.display = 'none'
        return
      }
      const tx = X(lines[0][1][0])
      cross.setAttribute('x1', tx)
      cross.setAttribute('x2', tx)
      cross.setAttribute('visibility', 'visible')
      tip.replaceChildren(
        el('div', { class: 't' }, localStamp.format(Math.max(x0, lines[0][1][0]) * 1000)),
        ...lines.map(([s, p]) =>
          el(
            'div',
            {},
            el('span', { class: 'key', style: `background:${cssVar(s.color)}` }),
            el('b', {}, counts ? p[1] : si(p[1], true)),
            ' ',
            s.name,
            s.band && p[2] != null
              ? el('span', { class: 't' }, ` (${si(p[2], true)} … ${si(p[3], true)})`)
              : '',
          ),
        ),
      )
      tip.style.display = 'block'
      const w = tip.offsetWidth
      tip.style.left = Math.min(Math.max(0, tx + 12 + w > W ? tx - w - 12 : tx + 12), W - w) + 'px'
    })
  }
  function sup(n) {
    return String(n)
      .replace('-', '⁻')
      .replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d])
  }
  function sci(v) {
    const e = Math.floor(Math.log10(v))
    return (v / 10 ** e).toFixed(1) + '×10' + sup(e)
  }
  function tauLabel(t) {
    return t < 3600
      ? Math.round(t / 60) + ' min'
      : t < 86400
        ? +(t / 3600).toFixed(1) + ' h'
        : +(t / 86400).toFixed(1) + ' d'
  }
  function loglog(box, series) {
    const all = series.flatMap((s) => s.pts).filter((p) => p[1] > 0)
    const data = series
      .filter((s) => !s.dash)
      .flatMap((s) => s.pts)
      .filter((p) => p[1] > 0)
    if (!data.length) {
      box.replaceChildren(el('div', { class: 'empty' }, 'Needs a few hours of locked data'))
      return
    }
    const W = Math.max(260, box.clientWidth),
      H = box.clientHeight,
      L = 64,
      Rt = 6,
      T = 8,
      B = 20,
      lg = Math.log10
    const x0 = lg(60),
      x1 = Math.max(lg(86400), lg(Math.max(...data.map((p) => p[0]))))
    let y0 = Math.floor(lg(Math.min(...all.map((p) => p[1])))),
      y1 = Math.ceil(lg(Math.max(...all.map((p) => p[1]))))
    if (y1 - y0 < 2) y0 = y1 - 2
    const X = (t) => L + ((lg(t) - x0) / (x1 - x0)) * (W - L - Rt),
      Y = (v) => T + ((y1 - lg(v)) / (y1 - y0)) * (H - T - B)
    const ns = 'http://www.w3.org/2000/svg',
      svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('width', W)
    svg.setAttribute('height', H)
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
    const add = (tag, a, text) => {
      const n = document.createElementNS(ns, tag)
      for (const k in a) n.setAttribute(k, a[k])
      if (text != null) n.textContent = text
      svg.append(n)
      return n
    }
    for (let e = y0; e <= y1; e++) {
      add('line', {
        x1: L,
        x2: W - Rt,
        y1: Y(10 ** e),
        y2: Y(10 ** e),
        stroke: cssVar('--line'),
        'stroke-width': 1,
      })
      add(
        'text',
        { x: L - 6, y: Y(10 ** e) + 4, 'text-anchor': 'end', class: 'axis sup' },
        '10' + sup(e),
      )
    }
    for (let e = Math.ceil(x0); e <= Math.floor(x1); e++)
      add(
        'text',
        {
          x: X(10 ** e),
          y: H - 4,
          'text-anchor': e === Math.floor(x1) ? 'end' : 'middle',
          class: 'axis sup',
        },
        '10' + sup(e) + ' s',
      )
    for (const s of series) {
      const color = cssVar(s.color),
        pts = s.pts.filter((p) => p[1] > 0)
      add('path', {
        d: pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(''),
        fill: 'none',
        stroke: color,
        'stroke-width': s.dash ? 1.5 : 2,
        'stroke-dasharray': s.dash ? '4 4' : 'none',
        'stroke-linejoin': 'round',
      })
      if (!s.dash) for (const p of pts) add('circle', { cx: X(p[0]), cy: Y(p[1]), r: 3, fill: color })
    }
    const cross = add('line', {
      y1: T,
      y2: H - B,
      stroke: cssVar('--muted'),
      'stroke-width': 1,
      visibility: 'hidden',
    })
    const tip = el('div', { class: 'tip' })
    box.replaceChildren(svg, tip)
    const taus = [...new Set(all.map((p) => p[0]))].sort((a, b) => a - b)
    svg.addEventListener('pointerleave', () => {
      cross.setAttribute('visibility', 'hidden')
      tip.style.display = 'none'
    })
    svg.addEventListener('pointermove', (ev) => {
      if (ev.offsetX < L) return
      const tau = taus.reduce((a, b) =>
          Math.abs(X(b) - ev.offsetX) < Math.abs(X(a) - ev.offsetX) ? b : a,
        ),
        tx = X(tau)
      cross.setAttribute('x1', tx)
      cross.setAttribute('x2', tx)
      cross.setAttribute('visibility', 'visible')
      tip.replaceChildren(
        el('div', { class: 't' }, `τ = ${tau} s (${tauLabel(tau)})`),
        ...series
          .map((s) => [s, s.pts.find((p) => p[0] === tau)])
          .filter(([, p]) => p)
          .map(([s, p]) =>
            el(
              'div',
              {},
              el('span', { class: 'key', style: `background:${cssVar(s.color)}` }),
              el('b', { class: 'sup' }, sci(p[1])),
              ' ',
              s.name,
            ),
          ),
      )
      tip.style.display = 'block'
      const w = tip.offsetWidth
      tip.style.left = Math.min(Math.max(0, tx + 12 + w > W ? tx - w - 12 : tx + 12), W - w) + 'px'
    })
  }
  let adevKey = ''
  function renderAdev(force) {
    const a = status?.adev ?? {},
      key = JSON.stringify(a)
    if (!force && key === adevKey) return // re-render only on new data, so an open tooltip survives polling
    adevKey = key
    const NAMES = { sys: ['System clock', '--s2'] }
    const series = Object.entries(NAMES)
      .filter(([k]) => a[k]?.length)
      .map(([k, [name, color]]) => ({ name, color, pts: a[k] }))
    loglog($('plot-adev'), series)
    legend('legend-adev', series)
  }
  function legend(id, series) {
    $(id).replaceChildren(
      ...series.map((s) =>
        el('span', {}, el('span', { class: 'key', style: `background:${cssVar(s.color)}` }), s.name),
      ),
    )
  }
  // Use the same time axis for position and clock so a missed fix is easy
  // to distinguish from a missed clock correction. Keep missing buckets empty.
  function renderLockTimeline(h) {
    const box = $('lock-timeline'),
      detail = $('lock-detail'),
      summary = $('reception-summary')
    const data = h.reception ?? []
    box.hidden = !data.length
    if (box.hidden) {
      detail.textContent = ''
      summary.textContent = 'Waiting for the first minute of receiver data.'
      return
    }
    const step = h.step,
      start = data[0][0],
      end = data.at(-1)[0]
    const lookup = new Map(data.map((r) => [r[0], r]))
    const slots = Array.from({ length: 1 + (end - start) / step }, (_, i) =>
      lookup.get(start + i * step),
    )
    const total = (column) => data.reduce((sum, r) => sum + r[column], 0)
    const row = (label, column) => {
      const cells = slots.map((r) =>
        r
          ? el('span', {}, el('i', { style: 'height:' + (100 * r[column]) / r[5] + '%' }))
          : el('span', { class: 'gap' }),
      )
      return el(
        'div',
        { class: 'lock-row' },
        el('header', {}, label, el('b', {}, `${total(column)} of ${total(5)} min`)),
        el('div', { class: 'lock-track' + (slots.length <= 90 ? ' minutes' : '') }, ...cells),
      )
    }
    const stamp = (t) => localStamp.format(t * 1000)
    const from = (t) => Math.max(t, h.since)
    const until = (t) => Math.max(from(t), Math.min(t + step, Math.floor(h.now / 60) * 60))
    box.replaceChildren(
      row('GNSS lock', 4),
      row('3D position fix', 3),
      el(
        'div',
        { class: 'lock-times' },
        el('span', {}, stamp(from(start))),
        el('span', {}, stamp(until(end))),
      ),
    )
    box.setAttribute('aria-valuemax', slots.length - 1)
    const tracks = [...box.querySelectorAll('.lock-track')]
    let index = -1
    function select(i) {
      i = Math.max(0, Math.min(slots.length - 1, i))
      if (i === index) return
      for (const track of tracks) {
        track.children[index]?.classList.remove('pointed')
        track.children[i].classList.add('pointed')
      }
      index = i
      const r = slots[i],
        t = start + i * step
      const at = step === 60 ? stamp(from(t)) : localStamp.formatRange(from(t) * 1000, until(t) * 1000)
      const reading = !r
        ? 'No recording'
        : step === 60
          ? [
              r[4] ? 'Time locked' : 'No time lock',
              r[3] ? '3D fix' : 'No 3D fix',
              r[1] + ' heard',
              r[2] + ' used',
            ].join(' · ')
          : `Time locked for ${r[4]} of ${r[5]} min · 3D fix in ${r[3]} of ${r[5]} samples`
      detail.textContent = at + ' · ' + reading
      box.setAttribute('aria-valuenow', i)
      box.setAttribute('aria-valuetext', detail.textContent)
    }
    box.onpointerdown = box.onpointermove = (e) => {
      const rect = box.getBoundingClientRect()
      if (rect.width) select(Math.floor(((e.clientX - rect.left) / rect.width) * slots.length))
    }
    box.onkeydown = (e) => {
      const next = {
        ArrowLeft: index - 1,
        ArrowRight: index + 1,
        ArrowUp: index + 1,
        ArrowDown: index - 1,
        Home: 0,
        End: slots.length - 1,
      }[e.key]
      if (next == null) return
      e.preventDefault()
      select(next)
    }
    select(slots.length - 1)
    summary.textContent = ''
    $('lock-history').querySelector('.help').dataset.tip =
      (step === 60
        ? 'Each block is one minute. '
        : 'Green shows the share of recorded minutes in each ' + step / 60 + '-minute interval. ') +
      'The clock can lock with a 2D fix. Tap a block or use the arrow keys to inspect it.'
  }
  function renderCounts() {
    const h = history
    const series = [
      ['Tracked', '--s1'],
      ['Used for fix', '--ok-ink'],
    ].map(([name, color], i) => ({
      name,
      color,
      pts: (h.reception ?? []).map((p) => [p[0], p[i + 1]]),
      gap: h.step * 1.5,
      step: true,
    }))
    plot($('plot-reception'), series, h.since, h.now, true)
    legend('legend-reception', series)
  }
  function renderHistory() {
    if (!history) return
    const h = history,
      step = h.step
    const servo = Object.entries(SERVO)
      .filter(([k]) => h.servo[k])
      .map(([k, [name, color]]) => ({ name, color, pts: h.servo[k], band: true, gap: step * 1.5 }))
    plot($('plot-servo'), servo, h.since, h.now)
    legend('legend-servo', servo.length > 1 ? servo : [])
    const falsetickers = new Set((status?.peers ?? []).filter((p) => p.state === 'x').map((p) => p.name))
    const comparisons = h.comparisons ?? Object.keys(h.peers).sort()
    const peers = comparisons
      .filter((name) => h.peers[name]?.length && !falsetickers.has(name))
      .map((name) => ({
        name,
        color: slotFor(name, comparisons),
        pts: h.peers[name],
        gap: Math.max(step * 1.5, 300),
      }))
    plot($('plot-peers'), peers, h.since, h.now)
    legend('legend-peers', peers)
    renderLockTimeline(h)
    renderCounts()
    const galmon = GALMON.filter(([, , k]) => k !== 'bds_utc' && h.galmon?.[k]?.length).map(
      ([name, c, k]) => ({
        name,
        color: GNSS_COLOR[c],
        pts: h.galmon[k],
        gap: Math.max(step * 1.5, 2700),
        step: true,
      }),
    ) // broadcast values hold until the next upload
    plot($('plot-galmon'), galmon, h.since, h.now)
    legend('legend-galmon', galmon)
  }

  // --- data ---
  async function loadStatus() {
    statusRequest?.abort()
    const request = (statusRequest = new AbortController())
    // Expire stalled requests before the next poll can supersede them.
    const timeout = setTimeout(() => request.abort(), STATUS_MS - 250)
    const t0 = (lastStatus = performance.now())
    const wallStart = Date.now()
    try {
      const r = await fetch($('status-link').href, { cache: 'no-store', signal: request.signal })
      if (!r.ok) throw new Error('Status unavailable')
      const t1 = performance.now()
      const s = await r.json()
      if (signal.aborted || statusRequest !== request) return
      const wallTime = Date.now()
      const rtt = t1 - t0
      if (
        !Number.isFinite(s.now) ||
        request.signal.aborted ||
        performance.now() - t0 >= STATUS_MS ||
        Math.abs(wallTime - wallStart) > STALE_MS
      )
        throw new Error('Invalid clock sample')
      // After boot Chrony may step the clock by hours. Discard any pending
      // history from the old clock and refresh on the next five-second poll.
      const stepped = status && Math.abs((s.now - status.now) * 1000 - (t1 - lastSuccess)) > STALE_MS
      if (stepped) {
        historyRequest?.abort()
        historyRequest = null
        history = null
        lastHistory = -Infinity
      }
      if (
        !status ||
        stepped ||
        Math.abs(wallTime - lastWallTime) > STALE_MS ||
        rtt <= bestRtt ||
        t1 - bestAt >= HISTORY_MS ||
        t1 - lastSuccess > STALE_MS
      ) {
        bestRtt = rtt
        bestAt = t1
        serverEpoch = s.now * 1000 - (t0 + t1) / 2
        $('clock-help').dataset.tip =
          `HTTPS sample at ${localTime.format(s.now * 1000)} · ${rtt.toFixed(1)} ms round trip. The ± estimate is half that delay. Unequal network paths can shift the result.`
      }
      $('clock-help').hidden = false
      const firstSample = !status
      lastSuccess = t1
      lastWallTime = wallTime
      if (!s.comparisons)
        s.comparisons = s.peers
          .filter((peer) => peer.mode === '^')
          .map((peer) => peer.name)
          .sort()
      status = s
      // Replace the placeholder immediately, then tick on server-second boundaries.
      clearTimeout(tickTimer)
      tick()
      // History can arrive first. Reapply Chrony's excluded peers once known.
      if (firstSample && history) renderHistory()
      unavailable = false
      $('status').className = 'pill ' + s.status
      if ($('status-text').textContent !== s.status_text) $('status-text').textContent = s.status_text
      renderTiles(s)
      renderStats(s.stats)
      renderAdev()
      renderConstellations(s)
      renderGalmon(s)
      renderPeers(s.peers, s.comparisons)
      renderFooter(s)
    } catch {
      if (signal.aborted || statusRequest !== request) return
      markUnavailable()
    } finally {
      clearTimeout(timeout)
    }
  }
  function markUnavailable() {
    if (unavailable) return
    unavailable = true
    $('status').className = 'pill bad'
    $('status-text').textContent = 'Status unavailable'
    $('reception-updated').textContent = 'Live data unavailable'
    for (const id of ['signal-count', 'position-state', 'timing-state']) $(id).textContent = '—'
    $('sync-note').textContent = status
      ? 'Last reading at ' + localTime.format(status.now * 1000) + '. Trying again…'
      : 'Waiting for the server…'
  }
  function historyWarning(message = '') {
    for (const id of ['history-warning', 'satellite-warning']) {
      $(id).textContent = message
      $(id).hidden = !message
    }
  }
  async function loadHistory() {
    historyRequest?.abort()
    lastHistory = performance.now()
    const request = (historyRequest = new AbortController())
    const timeout = setTimeout(() => request.abort(), 15000)
    const requested = range,
      path = new URL($('history-link').href)
    path.searchParams.set('range', requested)
    $('history-link').href = path
    for (const p of document.querySelectorAll('.plot')) p.classList.add('loading')
    try {
      const response = await fetch(path, { signal: request.signal })
      if (response.ok === false) throw new Error('History unavailable')
      const data = await response.json()
      if (signal.aborted || request !== historyRequest) return
      history = chartHistory(data, requested)
      const hasReception = Array.isArray(data.reception)
      $('lock-history').closest('section').hidden = !hasReception
      $('count-history').hidden = !hasReception
      renderHistory()
      historyWarning()
    } catch {
      if (signal.aborted || request !== historyRequest) return
      // Never show the previous range under a newly selected label.
      if (history && history.now - history.since === WINDOWS[requested]) {
        historyWarning(
          'Last chart update ' + localStamp.format(history.now * 1000) + '. Retrying in a minute.',
        )
        return
      }
      historyWarning()
      history = null
      for (const key of ['servo', 'peers', 'reception', 'galmon']) {
        $('plot-' + key).replaceChildren(
          el('div', { class: 'empty' }, 'History unavailable. Retrying in a minute.'),
        )
        legend('legend-' + key, [])
      }
      $('lock-timeline').hidden = true
      $('lock-detail').textContent = ''
      $('reception-summary').textContent = 'History unavailable. Retrying in a minute.'
    } finally {
      clearTimeout(timeout)
      if (!signal.aborted && request === historyRequest)
        for (const p of document.querySelectorAll('.plot')) p.classList.remove('loading')
    }
  }
  function showHint(t) {
    if (!t.dataset.tip) return
    const h = $('hint'),
      r = t.getBoundingClientRect()
    h.textContent = t.dataset.tip
    h.style.display = 'block'
    const w = h.offsetWidth,
      hh = h.offsetHeight
    h.style.left = Math.min(Math.max(8, r.left), innerWidth - w - 8) + 'px'
    h.style.top = (r.top - hh - 6 < 8 ? r.bottom + 6 : r.top - hh - 6) + 'px'
  }
  const hideHint = () => ($('hint').style.display = 'none')
  on(document, 'keydown', (e) => {
    if (e.key === 'Escape') hideHint()
  })
  on(document, 'click', (e) => {
    const t = e.target.closest('[data-tip]')
    if (t) showHint(t)
    else hideHint()
  })
  for (const ev of ['pointerover', 'focusin'])
    on(document, ev, (e) => {
      const t = e.target.closest?.('[data-tip]')
      t ? showHint(t) : ev === 'pointerover' && hideHint()
    })
  on(document, 'focusout', hideHint)
  on(window, 'scroll', hideHint, { passive: true })
  on(window, 'resize', hideHint)
  // All range pickers share one setting.
  for (const r of document.querySelectorAll('.range'))
    on(r, 'click', (e) => {
      const b = e.target.closest('button')
      if (!b) return
      range = b.dataset.r
      const url = new URL(location.href)
      if (range === '1h') url.searchParams.delete('range')
      else url.searchParams.set('range', range)
      window.history.replaceState(window.history.state, '', url)
      for (const x of document.querySelectorAll('.range button'))
        x.setAttribute('aria-pressed', x.dataset.r === range)
      loadHistory()
    })
  const redraw = () => {
    renderHistory()
    renderAdev(true)
  }
  // Layout can settle after the first history response, especially on mobile.
  // All plots share the same content width and have a fixed height.
  const observer = new ResizeObserver(redraw)
  observer.observe($('plot-servo'))
  on(matchMedia('(prefers-color-scheme: dark)'), 'change', redraw)
  for (const h of document.querySelectorAll('h2[id], h3[id]')) {
    if (h.closest('dialog')) continue
    const name = h.textContent
    if (h.dataset.help)
      h.append(
        el(
          'button',
          {
            type: 'button',
            class: 'help',
            'aria-label': 'About ' + name,
            'aria-describedby': 'hint',
            'data-tip': h.dataset.help,
          },
          '?',
        ),
      )
    h.append(el('a', { class: 'anchor', href: '#' + h.id, 'aria-label': 'Link to ' + name }, '#'))
  }
  // Charts and tables change the layout once loaded, so jump to a linked heading again.
  Promise.all([loadStatus(), loadHistory()]).then(
    () =>
      !signal.aborted &&
      location.hash &&
      document.getElementById(location.hash.slice(1))?.scrollIntoView(),
  )
  // Only poll while the tab is visible; catch up as soon as it's shown again.
  function poll(force = false) {
    if (document.hidden) return
    const now = performance.now()
    // Some browsers pause performance.now() during sleep. Compare successive
    // polls, so a failed status endpoint cannot accelerate history requests.
    const wall = Date.now()
    const resumed = Math.abs(wall - lastPoll) > STALE_MS
    lastPoll = wall
    if (force || resumed || now - lastStatus >= STATUS_MS - 1) loadStatus()
    if (force || resumed || now - lastHistory >= HISTORY_MS - 1) loadHistory()
  }
  let lastPoll = Date.now()
  const timer = setInterval(poll, STATUS_MS)
  on(document, 'visibilitychange', () => poll())
  on(window, 'online', () => {
    if (document.hidden) lastPoll = -Infinity
    else poll(true)
  })
  tick()

  return () => {
    controller.abort()
    statusRequest?.abort()
    historyRequest?.abort()
    clearInterval(timer)
    clearTimeout(tickTimer)
    observer.disconnect()
    document.querySelectorAll('h2 .anchor, h3 .anchor, h3 .help').forEach((el) => el.remove())
  }
}
