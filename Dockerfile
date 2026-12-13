FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS build
WORKDIR /site
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY next.config.js tsconfig.json ./
COPY app/ app/
COPY public/ public/
COPY tests/export.test.mjs tests/
COPY scripts/export.mjs scripts/
RUN npm run build && npm test

FROM ghcr.io/static-web-server/static-web-server:2@sha256:ccf2d666ffe5f8ef2ec96bc40f07757605998c04b78f7d8fdb98a584dd4f5717 AS server

FROM scratch
COPY --from=server /static-web-server /static-web-server
# Keep the Next.js server manifests and RSC payloads out of the public root.
COPY --from=build /site/out/index.html /site/out/favicon.svg /site/out/manifest.webmanifest /site/out/social.png /public/
COPY --from=build /site/out/logo.png /site/out/apple-touch-icon.png /site/out/icon-192.png /site/out/favicon.ico /public/
COPY --from=build /site/out/llms*.txt /site/out/robots.txt /site/out/sitemap.xml /public/
COPY --from=build /site/out/guide/index.html /public/guide/
COPY --from=build /site/out/_next/static/chunks/time-pi-*.js /public/_next/static/chunks/
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/static-web-server", "--root=/public", "--port=8080", "--security-headers=true", "--health=true"]
