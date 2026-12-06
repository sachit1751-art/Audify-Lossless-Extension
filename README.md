# Audify Lossless Extension

Add this server to Audify as an addon. It searches the provider adapters you configure and returns playable stream links and audio metadata.

**Important:** this repo is the addon server, not a music provider. It does not include provider accounts, catalogues, or upstream integrations. You must connect HTTPS adapters that you own or are authorised to use. The six provider names below are routing slots, not ready-made integrations.

## Quick start

You need Node.js 22.12 or newer.

```bash
git clone https://github.com/sachit1751-art/Audify-Lossless-Extension.git
cd Audify-Lossless-Extension
npm install
```

Add at least one provider adapter URL to your environment:

```bash
QOBUZ_UPSTREAM_BASE_URL=https://your-qobuz-adapter.example/api
```

Start the server:

```bash
npm run dev
```

It listens on `http://localhost:8787` by default. Check it:

```bash
curl http://localhost:8787/health
curl http://localhost:8787/manifest.json
curl "http://localhost:8787/search?q=Daft+Punk&quality=LOSSLESS"
```

## Connect it to Audify

1. Deploy this server to a host that supports Node.js or Cloudflare Workers.
2. Copy the server's public HTTPS URL.
3. In Audify, open **Settings → Sources → Add an Addon**.
4. Enter a name and paste the URL. Do not add `/search` or `/stream`.
5. Save, then search for a track supported by your configured adapter.

## Provider slots

| Route | Slot | Environment variable |
| --- | --- | --- |
| `/a` | Qobuz-DL | `QOBUZ_UPSTREAM_BASE_URL` |
| `/b` | LastBabe | `LASTBABE_BASE_URL` |
| `/c` | Monochrome | `MONOCHROME_BASE_URL` |
| `/d` | Deezer | `DEEZER_BASE_URL` |
| `/e` | Eljohnzc | `ELJOHNZC_BASE_URL` |
| `/f` | Instable | `INSTABLE_BASE_URL` |
| `/g` | Your custom adapter | `PROVIDER_BASE_URL` |

Use the root URL for multi mode. It searches every configured adapter concurrently. Use a route such as `/d` to search only that provider. A slot is active only when its HTTPS base URL is configured.

## Adapter API

Every adapter must implement these two endpoints:

`GET /search?q=TRACK&quality=LOSSLESS`

Return a JSON object containing a `tracks` array. Each track needs `id`, `title`, and `artist`. Optional fields: `album`, `duration` (seconds), `artworkURL`, `format`, and `audioQuality`.

`GET /stream/TRACK_ID?quality=LOSSLESS`

Return a JSON object containing `url`, an HTTPS audio URL. Optional verified metadata: `format`, `quality`, `codec`, `container`, `sampleRate`, `bitDepth`, `bitrate`, and `mimeType`. Set `encrypted` to `false` for unencrypted streams.

The server passes `LOSSLESS`, `HIGH`, or `LOW` to the adapter. It does not invent audio quality: only return metadata the adapter can verify. Stream URLs must be reachable by the user's device; private/local URLs and encrypted streams are rejected.

## Configuration

Copy `.env.example` and set the URL for each adapter you actually use. Optional bearer-token variables are `QOBUZDL_API_KEY`, `LASTBABE_API_KEY`, `MONOCHROME_API_KEY`, `DEEZER_API_KEY`, `ELJOHNZC_API_KEY`, `INSTABLE_API_KEY`, and `CUSTOM_API_KEY`. Keep tokens on the server. Never put them in the Audify app.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8787` | Node server port |
| `UPSTREAM_TIMEOUT_MS` | `10000` | Adapter request timeout |
| `ALLOWED_AUDIO_HOSTS` | empty | Optional comma-separated audio host allowlist |

## Cloudflare Workers

```bash
npm install
npx wrangler login
npx wrangler secret put QOBUZDL_API_KEY
npx wrangler deploy
```

Set adapter URLs as Worker variables and API keys as Worker secrets in the Cloudflare dashboard. Add only the providers you have configured. For local Worker testing, run `npm run dev:cf` and put secrets in `.dev.vars`.

## Test

```bash
npm run check
```

## What this server does not do

- It does not provide music catalogues or upstream provider credentials.
- It does not bypass DRM, decrypt protected streams, or download/store audio.
- It does not proxy audio bytes; the player connects to the returned audio URL.
- It cannot guarantee that an upstream adapter or signed URL will remain available.

Use only services and content you are authorised to access. This is an independent project and is not affiliated with the providers listed above.

## License

MIT. See [LICENSE](LICENSE).
