#!/usr/bin/env bash
set -euo pipefail

container=$(docker run -d --read-only --cap-drop ALL --security-opt no-new-privileges \
  -p 127.0.0.1::8080 "$1")
trap 'docker rm -f "$container" >/dev/null' EXIT
base="http://$(docker port "$container" 8080/tcp)"

curl -fsS --retry 5 --retry-connrefused --max-time 5 "$base/health" >/dev/null
html=$(curl -fsS "$base/")
grep -Fq 'ntp1.time-pi.com' <<<"$html"
chunk=$(grep -oE '/_next/static/chunks/time-pi-[a-zA-Z0-9_.~-]+\.js' <<<"$html" | sed -n '1p')
test -n "$chunk"
curl -fsS "$base$chunk" >/dev/null
guide=$(curl -fsS "$base/guide/")
grep -Fq 'NTP setup guide' <<<"$guide"
for path in robots.txt sitemap.xml llms.txt llms-full.txt social.png logo.png apple-touch-icon.png icon-192.png favicon.ico favicon.svg manifest.webmanifest; do
  curl -fsS "$base/$path" >/dev/null
done
for path in .env.local package.json index.txt; do
  test "$(curl -sS -o /dev/null -w '%{http_code}' "$base/$path")" = 404
done
