# Time Pi

[Time Pi](https://time-pi.com/) shows the time, satellite reception, stability and NTP comparisons for `ntp1.time-pi.com`. Configure an NTP client to use that hostname on UDP port 123. The [setup guide](https://time-pi.com/guide/) explains how to check the source and read the measurements.

![Time Pi live NTP dashboard](public/social.png)

Select [ntp-01.jeffgeerling.com](https://time-pi.com/?server=ntp-01.jeffgeerling.com) to see readings from its upstream studio Pi at [time.jeffgeerling.com](https://time.jeffgeerling.com/). The public NTP endpoint serves stratum 2. The studio Pi reports its own hardware clock and satellite lock.

## Development

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Development requests to `/api/status` and `/api/history` use the public HTTPS endpoints. No local clock hardware or credentials are required. To test from a second device on a trusted network, set `DEV_ORIGIN` in an untracked `.env.local` to the dev machine’s hostname or address without a scheme or port. Restart the dev server after changing this setting.

Run `npm run build` for production. Next.js prerenders both routes with inline styles. The export step in `scripts/export.mjs` removes framework boot scripts from these static pages. The guide needs no JavaScript. The dashboard loads one hashed module built from `app/client.ts` and `app/readings.js`. The same controller runs in development through `app/Mount.tsx`. Keep interactions in that controller and test the export when adding new client features.

The dashboard fetches status and history in parallel. Only fresh status samples set the clock. The first valid sample displays immediately, then the display ticks on server-second boundaries. The clock advances using monotonic elapsed time so a correction on your device changes the comparison independently. Focus or tap the question mark beside the comparison to see the sample time and HTTPS round trip.

The clock clears after 15 seconds without a valid reading. A failed chart refresh keeps the last successful data for the same range with its timestamp. Both endpoints refresh when the browser comes back online. Share a range with a link such as [24 hours of satellite data](https://time-pi.com/?range=24h#satellites).

## Validation

```sh
npm run typecheck
npm run build
npm test
npx playwright install chromium
npm run test:browser
```

CI runs formatting, TypeScript, export and Chromium checks on pull requests and pushes to `master`. Run `npm run format:check` to check formatting. After building and installing Chromium, run `TEST_STATIC=1 npm run test:browser` to reproduce CI locally. Playwright serves `out/` with Python 3 on loopback and supplies synthetic clock and chart data. This mode checks the UI independently of the live telemetry service.

Security checks run on the same events and weekly. They cover Git history for secrets, workflow syntax, npm dependencies and CodeQL for JavaScript, TypeScript and GitHub Actions. Both workflows support manual runs.

The export tests read the generated files in `out/`. Browser tests expect a running dev server. Set `TEST_BASE_URL` to check a deployed site instead. Run `npm run format` to format the source.

## Container image

The Containers workflow builds and smoke-tests `ghcr.io/abhi1693/time-pi` on native Linux AMD64 and ARM64 runners. Pull requests, pushes to `master` and manual runs verify the image. Publishing a GitHub release tagged `vX.Y.Z` publishes the multi-platform image as `X.Y.Z` after scanning and attestation. Only stable releases advance `latest`.

```sh
docker build -t abhi1693/time-pi:local .
bash scripts/smoke-image.sh abhi1693/time-pi:local
docker run --rm --read-only --cap-drop ALL -p 127.0.0.1:8080:8080 abhi1693/time-pi:local
```

The container serves the static frontend on port 8080 and exposes `/health`. Route the two API paths below to the public telemetry backend on the same origin for live readings. Keep the backend's privacy filters and rate limits in place.

## Hosting

Serve the static export at the domain root. Keep `/guide/` at its canonical URL and provide the following read-only endpoints on the same origin. The deployed site keeps its telemetry backend separate from this frontend.

| Endpoint | Purpose |
| --- | --- |
| [Status](https://time-pi.com/api/status?server=ntp1) | Fresh clock sample, lock, peers and stability. Send `Cache-Control: no-store`. |
| [History](https://time-pi.com/api/history?server=ntp1&range=1h) | Clock, peer and satellite series. The range can be `1h`, `24h`, `7d` or `30d`. |

Declare public NTP hostnames in `app/clocks.ts`. Both endpoints accept the configured server ID or, by default, the NTP hostname. Configure the corresponding allowlisted telemetry source on the backend. Set `telemetryHost` when readings come from a separate clock and `reference` to `PHC` for a hardware clock. Omit `reception` for feeds without satellite history.

The site publishes [robots.txt](https://time-pi.com/robots.txt), a [sitemap](https://time-pi.com/sitemap.xml), [llms.txt](https://time-pi.com/llms.txt) and a [plain-text reference](https://time-pi.com/llms-full.txt). Update the guide and text reference together. The dashboard and guide use the clock mark from `public/favicon.svg`. Its raster exports include the 512×512 `/logo.png` used for `og:logo` and structured data, a 192px manifest icon, a 180px Apple touch icon and a multi-size favicon. The sharing image in `public/social.png` is a 1200 × 630 rendering of `assets/social.svg`.

## License and credits

[GPL-3.0-or-later](LICENSE). The dashboard, chart logic and styling adapt [Jeff Geerling’s Time Pi](https://github.com/geerlingguy/time-pi/tree/131e012fdd9171287d2d334d99e5cb350649f0c3). This version adds the Next.js frontend, browser-local time, public setup guide, clock selection, lock timeline and interactive charts. Constellation comparisons draw on [Galmon](https://galmon.eu/) and [BIPM Circular T](https://www.bipm.org/en/time-ftp/circular-t).
