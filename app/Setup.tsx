function copyButton(id: string, label: string) {
  return (
    <button type="button" data-copy={id} aria-label={label}>
      Copy
    </button>
  )
}

export default function Setup({ hostname }: { hostname: string }) {
  return (
    <>
      <button
        type="button"
        id="use-this-time-server"
        aria-haspopup="dialog"
        aria-controls="setup-dialog"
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
      <dialog id="setup-dialog" aria-labelledby="setup-title">
        <div className="setup-card">
          <div className="setup-heading">
            <h2 id="setup-title">Use this time server</h2>
            <button type="button" id="setup-close" aria-label="Close setup">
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
          <p id="ntp-note" className="small" hidden />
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
              <select id="setup-os" defaultValue="other">
                <option value="windows">Windows</option>
                <option value="macos">macOS</option>
                <option value="linux">Linux</option>
                <option value="android">Android</option>
                <option value="ios">iOS / iPadOS</option>
                <option value="chromeos">ChromeOS</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label id="setup-linux" hidden>
              Time service
              <select id="setup-service" defaultValue="chrony">
                <option value="chrony">Chrony</option>
                <option value="timesyncd">systemd-timesyncd</option>
              </select>
            </label>
          </div>
          <div id="setup-steps">
            <ol data-setup="windows" hidden>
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
            <ol data-setup="macos" hidden>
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
            <ol data-setup="chrony" hidden>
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
            <ol data-setup="timesyncd" hidden>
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
            <p data-setup="android" hidden>
              Standard Android settings don’t offer a custom time server. To set up another device,
              select its operating system above.
            </p>
            <p data-setup="ios" hidden>
              iOS and iPadOS don’t offer a custom time server in Settings. To set up another device,
              select its operating system above.
            </p>
            <p data-setup="chromeos" hidden>
              ChromeOS sets the time automatically. To set up another device, select its operating system
              above.
            </p>
            <ol data-setup="other" hidden>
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
          <div id="copy-result" className="small" role="status" />
          <p className="small">
            <a href="/guide/">Setup guide and troubleshooting</a>
          </p>
        </div>
      </dialog>
    </>
  )
}
