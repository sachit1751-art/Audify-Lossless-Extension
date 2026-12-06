# Audify Lossless Extension

A self-hosted HTTP addon that speaks **Audify's existing Addon protocol**. It exposes a manifest, catalogue search, and stream metadata endpoints. The service does not bundle music, scrape streaming websites, bypass DRM, or store audio.

> **Important:** this repository is the Audify-compatible extension server and provider adapter. It does not include a music catalogue or a streaming-provider account. To return playable tracks, configure `PROVIDER_BASE_URL` to an HTTPS adapter for a provider you own or are authorised to access. A FLAC label is only truthful when the upstream actually supplies FLAC audio.

## What it supports

- Audify `GET /manifest.json`, `GET /search?q=...&quality=...`, and `GET /stream/:id` routes.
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
   | `PROVIDER_BASE_URL` | Yes | HTTPS base URL of your provider adapter |
   | `PROVIDER_API_KEY` | No | Bearer token for that adapter |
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

The manifest advertises `LOSSLESS` as the default quality. Audify can request `LOSSLESS`, `HIGH`, or `LOW`; this server forwards the selected tier to your provider adapter.

## Provider adapter contract

The configured provider adapter must expose these two HTTPS endpoints under `PROVIDER_BASE_URL`.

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
PROVIDER_BASE_URL=https://your-provider.example/api npm run dev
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
