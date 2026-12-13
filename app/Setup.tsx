'use client'

import { useEffect, useRef, useState } from 'react'

function browserOS() {
  const hints = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
  const platform = hints?.platform || navigator.platform || ''
  const device = platform + ' ' + navigator.userAgent
  if (/Android/i.test(device)) return 'android'
  if (/CrOS|Chrome OS/i.test(device)) return 'chromeos'
  // iPads requesting a desktop site can identify themselves as Macs.
  if (
    /iPhone|iPad|iPod|\biOS\b/i.test(device) ||
    (/Mac/i.test(platform) && navigator.maxTouchPoints > 1)
  )
    return 'ios'
  if (/Windows|Win32|Win64/i.test(device)) return 'windows'
  if (/Mac/i.test(device)) return 'macos'
  if (/Linux/i.test(device)) return 'linux'
  return 'other'
}

async function copyCode(code: HTMLElement) {
  try {
    await navigator.clipboard.writeText(code.textContent ?? '')
    return true
  } catch {
    // Retain the selection for manual copying if the browser denies both methods.
    const selection = window.getSelection()
    if (!selection) return false
    selection.selectAllChildren(code)
    try {
      if (document.execCommand('copy')) {
        selection.removeAllRanges()
        return true
      }
    } catch {
      return false
    }
    return false
  }
}

export default function Setup({ hostname }: { hostname: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const osField = useRef<HTMLSelectElement>(null)
  const [os, setOS] = useState('')
  const [service, setService] = useState('chrony')
  const [result, setResult] = useState<{ copied: string; message: string } | null>(null)
  const steps = os === 'linux' ? service : os

  useEffect(() => {
    if (!result?.copied) return
    const timer = window.setTimeout(() => setResult(null), 1800)
    return () => window.clearTimeout(timer)
  }, [result])

  function openSetup() {
    if (!os) setOS(browserOS())
    const modal = dialog.current
    if (!modal) return
    modal.showModal()
    modal.scrollTop = 0
    osField.current?.focus({ preventScroll: true })
  }

  async function copy(id: string) {
    const code = document.getElementById(id)
    if (!code) return
    const copied = await copyCode(code)
    if (!dialog.current?.open || !code.getClientRects().length) return
    setResult({
      copied: copied ? id : '',
      message: copied ? 'Copied ' + code.textContent : 'Text selected. Use your device’s Copy command.',
    })
  }

  function copyButton(id: string, label: string) {
    return (
      <button type="button" data-copy={id} aria-label={label} onClick={() => copy(id)}>
        {result?.copied === id ? 'Copied' : 'Copy'}
      </button>
    )
  }

  return (
    <>
      <button
        type="button"
        id="use-this-time-server"
        ref={trigger}
        aria-haspopup="dialog"
        aria-controls="setup-dialog"
        onClick={openSetup}
      >
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <path d="M12 7v5l3 2M20.9 10.5a9 9 0 1 0-10.4 10.4M18 14v8m-4-4h8" />
        </svg>
        <span className="setup-full">Use this time server</span>
        <span className="setup-short">
          Set up<span className="sr-only"> time server</span>
        </span>
      </button>
      <dialog
        id="setup-dialog"
        ref={dialog}
        aria-labelledby="setup-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}
        onClose={() => {
          setResult(null)
          trigger.current?.focus({ preventScroll: true })
        }}
      >
        <div className="setup-card">
          <div className="setup-heading">
            <h2 id="setup-title">Use this time server</h2>
            <button
              type="button"
              id="setup-close"
              aria-label="Close setup"
              onClick={() => dialog.current?.close()}
            >
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div className="setup-address">
            <div>
              <div className="small">Time server address</div>
              <code id="ntp-address">{hostname}</code>
              <div className="small">NTP · UDP 123</div>
            </div>
            {copyButton('ntp-address', 'Copy server address')}
          </div>
          <div className="setup-fields">
            <label>
              Operating system
              <select
                id="setup-os"
                ref={osField}
                value={os || 'other'}
                onChange={(event) => {
                  setOS(event.target.value)
                  setResult(null)
                }}
              >
                <option value="windows">Windows</option>
                <option value="macos">macOS</option>
                <option value="linux">Linux</option>
                <option value="android">Android</option>
                <option value="ios">iOS / iPadOS</option>
                <option value="chromeos">ChromeOS</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label id="setup-linux" hidden={os !== 'linux'}>
              Time service
              <select
                id="setup-service"
                value={service}
                onChange={(event) => {
                  setService(event.target.value)
                  setResult(null)
                }}
              >
                <option value="chrony">Chrony</option>
                <option value="timesyncd">systemd-timesyncd</option>
              </select>
            </label>
          </div>
          <div id="setup-steps">
            <ol data-setup="windows" hidden={steps !== 'windows'}>
              <li>
                Open <strong>Control Panel → Date and Time → Internet Time</strong>.
              </li>
              <li>
                Choose <strong>Change settings</strong> and turn on Internet time synchronization.
              </li>
              <li>
                Paste the address into <strong>Server</strong>, then click <strong>Update now</strong>{' '}
                and <strong>OK</strong>.
              </li>
            </ol>
            <ol data-setup="macos" hidden={steps !== 'macos'}>
              <li>
                Open <strong>System Settings → General → Date &amp; Time</strong>.
              </li>
              <li>
                Turn on <strong>Set time and date automatically</strong>.
              </li>
              <li>
                Click <strong>Set</strong> next to the time source, paste the address and click{' '}
                <strong>Done</strong>.
              </li>
            </ol>
            <ol data-setup="chrony" hidden={steps !== 'chrony'}>
              <li>
                Open <code>/etc/chrony/chrony.conf</code> on Debian or Ubuntu, or{' '}
                <code>/etc/chrony.conf</code> on Fedora or RHEL.
              </li>
              <li>
                Add this line and save the file.
                <div className="setup-code">
                  <code id="ntp-chrony">{`server ${hostname} iburst`}</code>
                  {copyButton('ntp-chrony', 'Copy Chrony configuration')}
                </div>
              </li>
              <li>
                Run <code>sudo systemctl restart chrony</code> (use <code>chronyd</code> on Fedora or
                RHEL), then check <code>chronyc sources -n</code>.
              </li>
            </ol>
            <ol data-setup="timesyncd" hidden={steps !== 'timesyncd'}>
              <li>
                Open <code>/etc/systemd/timesyncd.conf</code>.
              </li>
              <li>
                Set the following line under <code>[Time]</code> and save.
                <div className="setup-code">
                  <code id="ntp-timesyncd">{`NTP=${hostname}`}</code>
                  {copyButton('ntp-timesyncd', 'Copy systemd-timesyncd configuration')}
                </div>
              </li>
              <li>
                Run <code>sudo systemctl restart systemd-timesyncd</code> and check{' '}
                <code>timedatectl timesync-status</code>.
              </li>
            </ol>
            <p data-setup="android" hidden={steps !== 'android'}>
              Standard Android settings don’t offer a custom time server. To set up another device,
              select its operating system above.
            </p>
            <p data-setup="ios" hidden={steps !== 'ios'}>
              iOS and iPadOS don’t offer a custom time server in Settings. To set up another device,
              select its operating system above.
            </p>
            <p data-setup="chromeos" hidden={steps !== 'chromeos'}>
              ChromeOS sets the time automatically. To set up another device, select its operating system
              above.
            </p>
            <ol data-setup="other" hidden={steps !== 'other'}>
              <li>
                Open your device’s date and time settings and look for <strong>NTP</strong> or{' '}
                <strong>Network time</strong>.
              </li>
              <li>
                Enter the server address above. If asked for a port, use <strong>UDP 123</strong>.
              </li>
              <li>Save your settings and start a time sync.</li>
            </ol>
          </div>
          <div id="copy-result" className={result?.copied ? 'small sr-only' : 'small'} role="status">
            {result?.message}
          </div>
          <p className="small">
            <a href="/guide/">Setup guide and troubleshooting</a>
          </p>
        </div>
      </dialog>
    </>
  )
}
