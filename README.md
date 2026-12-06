# Audify Lossless Extension

A self-hosted HTTP addon that speaks **Audify's existing Addon protocol**. It exposes a manifest, catalogue search, and stream metadata endpoints. The service does not bundle music, scrape streaming websites, bypass DRM, or store audio.

> **Important:** this repository is the Audify-compatible extension server and provider router. It does not include music catalogues or streaming-provider accounts. Configure one or more provider URLs to HTTPS adapters you own or are authorised to access. A FLAC label is only truthful when the upstream actually supplies FLAC audio.

## What it supports

- Audify `GET /manifest.json`, `GET /search?q=...&quality=...`, and `GET /stream/:id` routes.
- Six provider slots matching Echo's list: Qobuz-DL, LastBabe, Monochrome, Deezer, Eljohnzc, and Instable.
- Multi mode queries every configured provider concurrently and merges successful search results.
- Individual provider routes: `/a` through `/f`; optional custom provider route `/g`.
- Lossless, High, and Low quality negotiation.
- FLAC codec/container, sample-rate, bit-depth, bitrate, and MIME metadata passthrough.
- Playback-only policy (`allowDownloads: false`).
- Cloudflare Workers and Node.js deployments.
- No audio storage, stream proxying, DRM handling, or credential exposure to the player.

## Deploy to Cloudflare Workers

1. Fork this repository.
2. In Cloudflare, create a Worker and connect the fork, or deploy from a local checkout.
3. Set the Worker secrets/variables:

   | Variable | Required | Purpose |
   | --- | --- | --- |
   | `QOBUZ_UPSTREAM_BASE_URL` | No | Qobuz-DL adapter |
   | `LASTBABE_BASE_URL` | No | LastBabe adapter |
   | `MONOCHROME_BASE_URL` | No | Monochrome adapter |
   | `DEEZER_BASE_URL` | No | Deezer adapter |
   | `ELJOHNZC_BASE_URL` | No | Eljohnzc adapter |
   | `INSTABLE_BASE_URL` | No | Instable adapter |
   | `PROVIDER_BASE_URL` | No | Optional custom seventh adapter |
   | `{PROVIDER}_API_KEY` | No | Provider-specific bearer token, e.g. `DEEZER_API_KEY` |
   | `UPSTREAM_TIMEOUT_MS` | No | Request timeout; defaults to 10 seconds |
   | `ALLOWED_AUDIO_HOSTS` | No | Comma-separated audio CDN host allowlist |

4. Deploy with `npm install` and `npm run deploy`.
5. Check `https://YOUR-WORKER.workers.dev/health` and `/manifest.json`.

For local development, copy `.env.example` to `.dev.vars` and run `npm run dev:cf` after installing Wrangler, or use `npm run dev` with environment variables set in your shell.

## Connect to Audify

1. Deploy the Worker and copy its root URL. Do not append `/search` or `/stream`.
2. In Audify, open **Settings → Sources → Add an Addon**.
3. Name it `Audify Lossless` and paste the Worker URL.
4. Save it, then search for a track your configured provider supports.

The root route runs multi mode across every configured provider. Individual routes are `/a` Qobuz-DL, `/b` LastBabe, `/c` Monochrome, `/d` Deezer, `/e` Eljohnzc, `/f` Instable, and `/g` custom. The manifest is available at the root and each provider prefix. Audify can request `LOSSLESS`, `HIGH`, or `LOW`; this server forwards the selected tier to each provider adapter.

## Provider adapter contract

Each configured provider adapter must expose these two HTTPS endpoints under its base URL. Multi mode queries all configured adapters concurrently.

### `GET /search?q={query}&quality={LOSSLESS|HIGH|LOW}`

Return JSON:

```json
{
  "tracks": [
    {
      "id": "provider-track-id",
      "title": "Track title",
      "artist": "Artist name",
      "album": "Album name",
      "duration": 245,
      "artworkURL": "https://cdn.example/cover.jpg",
      "format": "FLAC",
      "audioQuality": "LOSSLESS"
    }
  ]
}
```

### `GET /stream/{id}?quality={LOSSLESS|HIGH|LOW}`

Return JSON:

```json
{
  "url": "https://media.example/track.flac?signature=...",
  "format": "FLAC",
  "quality": "LOSSLESS",
  "codec": "flac",
  "container": "flac",
  "sampleRate": 96000,
  "bitDepth": 24,
  "bitrate": 2304000,
  "mimeType": "audio/flac",
  "encrypted": false
}
```

Only the fields your provider can verify should be returned. Do not invent sample rates, bit depths, bitrates, or codecs. Stream URLs must be public HTTPS URLs accessible to the device; local/private-network URLs and encrypted streams are rejected. If your provider needs credentials, keep them on the server and use `PROVIDER_API_KEY` for the adapter request.

## Local development

Requires Node.js 22.12 or newer.

```bash
npm install
npm run check
QOBUZ_UPSTREAM_BASE_URL=https://your-provider.example/api npm run dev
```

The Node server listens on port `8787` by default. Set `PORT` to change it.

## Security and limitations

- The extension forwards only the configured provider API key to the provider adapter. It never sends that key to the audio CDN.
- Upstream redirects are rejected; JSON responses are size-limited and requests time out.
- Returned stream URLs must use HTTPS and may be restricted with `ALLOWED_AUDIO_HOSTS`.
- The service does not fetch, relay, cache, or persist audio bytes.
- A signed URL can expire; the provider adapter should issue a fresh URL for each stream request.
- Lossless output still depends on the source file, Audify's playback path, Android audio routing, and the connected hardware. Bluetooth and Android resampling can change the final output.
- Use only providers and content you are legally entitled to access. This project is not affiliated with any streaming service.

## License

MIT. See [LICENSE](LICENSE).
