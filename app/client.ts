import { startDashboard } from './readings'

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

// The dev server and exported HTML share this one set of browser behaviors.
export function mountDashboard() {
  const events = new AbortController()
  const { signal } = events
  const server = document.querySelector<HTMLSelectElement>('#server')!
  const requested = new URLSearchParams(location.search).get('server')
  const selected = Array.from(server.options).find((opt) => opt.value === requested) || server.options[0]
  server.value = selected.value
  const hostname = selected.text
  document.getElementById('server-host')!.textContent = hostname
  document.getElementById('ntp-address')!.textContent = hostname
  document.getElementById('ntp-chrony')!.textContent = `server ${hostname} iburst`
  document.getElementById('ntp-timesyncd')!.textContent = `NTP=${hostname}`
  for (const id of ['status-link', 'history-link']) {
    const link = document.querySelector<HTMLAnchorElement>('#' + id)!
    const url = new URL(link.href)
    url.searchParams.set('server', selected.value)
    link.href = url.href
  }
  server.addEventListener(
    'change',
    () => {
      const url = new URL(location.href)
      url.searchParams.set('server', server.value)
      location.assign(url.href)
    },
    { signal },
  )

  const trigger = document.getElementById('use-this-time-server')!
  const dialog = document.querySelector<HTMLDialogElement>('#setup-dialog')!
  const os = dialog.querySelector<HTMLSelectElement>('#setup-os')!
  const service = dialog.querySelector<HTMLSelectElement>('#setup-service')!
  const result = dialog.querySelector<HTMLElement>('#copy-result')!
  let timer: number | undefined
  let copied: HTMLButtonElement | undefined
  function resetCopy() {
    clearTimeout(timer)
    if (copied) copied.textContent = 'Copy'
    copied = undefined
    result.textContent = ''
    result.classList.remove('sr-only')
  }
  function updateSteps() {
    resetCopy()
    const linux = os.value === 'linux'
    document.getElementById('setup-linux')!.hidden = !linux
    for (const item of dialog.querySelectorAll<HTMLElement>('[data-setup]')) {
      item.hidden = item.dataset.setup !== (linux ? service.value : os.value)
    }
  }
  os.value = browserOS()
  updateSteps()
  dialog.addEventListener('change', updateSteps, { signal })
  trigger.addEventListener(
    'click',
    () => {
      dialog.showModal()
      dialog.scrollTop = 0
      os.focus({ preventScroll: true })
    },
    { signal },
  )
  dialog.addEventListener(
    'close',
    () => {
      resetCopy()
      trigger.focus({ preventScroll: true })
    },
    { signal },
  )
  dialog.addEventListener(
    'click',
    async (event) => {
      if (!(event.target instanceof Element)) return
      if (event.target === dialog || event.target.closest('#setup-close')) return dialog.close()
      const button = event.target.closest<HTMLButtonElement>('[data-copy]')
      if (!button) return
      const code = document.getElementById(button.dataset.copy!)!
      const ok = await copyCode(code)
      if (signal.aborted || !dialog.open || !code.getClientRects().length) return
      resetCopy()
      if (ok) {
        copied = button
        button.textContent = 'Copied'
        result.classList.add('sr-only')
        result.textContent = 'Copied ' + code.textContent
        timer = window.setTimeout(resetCopy, 1800)
      } else result.textContent = 'Text selected. Use your device’s Copy command.'
    },
    { signal },
  )

  const stop = startDashboard()
  return () => {
    events.abort()
    resetCopy()
    stop()
  }
}
